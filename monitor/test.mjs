// test.mjs: run with ~/.local/node/bin/node --test test.mjs   (no network, nothing real is touched)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flatten, dropPrivate, consoleModel } from './lib/state.mjs';
import { assess, traceChannels } from './lib/sound.mjs';
import { allowed, guardedClient } from './lib/ucnet.mjs';
import { Memory } from './lib/memory.mjs';
import { LevelTracker, flowOf, db } from './lib/levels.mjs';

import { site } from './lib/site.mjs'; site.avb = { '000A92FFFE000024': 'r24', '000A92FFFE000032': 'c32', AAAAAAAAAAAA0000: 'mac' }; // the numbers of the invented consoles, whatever site.json says
const HERE = path.dirname(fileURLToPath(import.meta.url));
const R = JSON.parse(fs.readFileSync(path.join(HERE, 'replay/incident-2026-12-22.json'), 'utf8'));
const load = (f, id) => f && consoleModel(dropPrivate(flatten(JSON.parse(fs.readFileSync(path.join(HERE, 'replay/snapshots', f), 'utf8')).state.internal)), id);
const frame = (i) => { const f = R.frames[i]; return { c32: load(f.c32, 'c32') || null, r24: load(f.r24, 'r24') || null, mac: f.mac, sr: f.sr === false ? null : R.superrack }; };
const pkt = (code, body = '') => Buffer.concat([Buffer.from('UC\0\x01\0\0' + code, 'latin1'), Buffer.alloc(4), Buffer.from(body, 'latin1')]);

test('guard: only reading requests get out', () => {
  for (const p of [pkt('KA'), pkt('JM', '....{"id": "Subscribe"}'), pkt('JM', '....{"id":"Unsubscribe"}'), pkt('FR', '..Listpresets/proj'), pkt('FR', '..Ftbr')]) assert.equal(allowed(p), true);
  for (const p of [pkt('PV', 'line/ch1/mute'), pkt('PC', 'x'), pkt('PS', 'x'), pkt('MB', 'x'), pkt('FD', 'x'), pkt('JM', '....{"id":"RestorePreset"}'), pkt('JM', '....{"id":"StorePreset"}'), pkt('FR', '..Send'), pkt('UM')]) assert.equal(allowed(p), false);
  assert.equal(allowed(pkt('UM'), { meters: true }), true);
});
test('guard: the library\'s own mute, fader and scene calls are stopped before the socket', async () => {
  const blocked = []; const c = guardedClient('127.0.0.1', { onBlocked: (x) => blocked.push(x) }); let wrote = 0; c.conn.write = () => { wrote++; return true; };
  await c._sendPacket('PV', Buffer.from('line/ch1/mute\0\0\0\0\0\x80\x3f', 'latin1')); await c._sendPacket('JM', Buffer.from('....{"id":"RestorePreset"}'));
  assert.deepEqual([blocked, wrote], [['PV', 'JM'], 0]); c.conn.destroy();
});
test('no secrets or account names in the model', () => {
  const flat = dropPrivate(flatten(JSON.parse(fs.readFileSync(path.join(HERE, 'replay/snapshots', R.frames[3].c32), 'utf8')).state.internal));
  assert.equal([...flat.keys()].some((k) => /access_code|registered_user|passw|^permissions|^users/i.test(k)), false);
});
test('19:15: the AVB failure is urgent, from the log alone', () => { const s = assess(frame(0)); assert.equal(s.level, 'crit'); assert.ok(s.alerts.some((a) => a.id === 'avb-errors')); });
test('19:39: without AVB data it does not claim that all is well', () => { const s = assess(frame(1)); assert.notEqual(s.level, 'ok'); assert.equal(s.chain.find((n) => n.id === 'avb').level, 'unknown'); });
test('19:48: working system has no urgent alert, known findings are found', () => {
  const s = assess(frame(3)); const ids = s.alerts.map((a) => a.id);
  assert.equal(s.alerts.filter((a) => a.level === 'crit').length, 0, JSON.stringify(ids));
  for (const id of ['fx-mute', 'backup', 'names']) assert.ok(ids.includes(id), id + ' missing in ' + ids);
});
test('path of a channel: Jana and a wireless microphone', () => {
  const f = frame(3); const t = traceChannels(f.c32, f.r24, f.sr);
  const j = t[7]; assert.deepEqual([j.name, j.origin.dev, j.origin.input, j.stageCh, j.avbNeeded, j.rack, j.input], ['Jana', '24R', 8, 8, 1, 2, 40]);
  const s1 = t[11]; assert.deepEqual([s1.origin.dev, s1.origin.input, s1.stageCh, s1.avbNeeded, s1.rack], ['SL32', 1, 15, 6, 22]);
});
test('faults are recognised', () => {
  const f = frame(3); const crit = (x) => assess({ ...f, ...x }).alerts.filter((a) => a.level === 'crit').map((a) => a.id);
  assert.deepEqual(crit({ mac: { ...f.mac, streams: f.mac.streams.map((s, i) => ({ ...s, streaming: i !== 1 })) } }), ['avb-streams']);
  assert.deepEqual(crit({ mac: { ...f.mac, devices: f.mac.devices.filter((d) => d.name !== 'StudioLive 32') } }), ['usb-missing']);
  assert.deepEqual(crit({ mac: { ...f.mac, procs: { superrack: null } } }), ['superrack-off']);
  assert.deepEqual(crit({ c32: { ...f.c32, main: { ...f.c32.main, mute: true } } }), ['main-mute']);
});
test('everything off is rest, not an alarm', () => assert.equal(assess({ c32: null, r24: null, mac: { procs: { superrack: null }, devices: [], streams: [] }, sr: null }).level, 'rest'));
test('learning: speaks only after 3 equal days, and "normal" ends when the facts change', () => {
  const m = new Memory(fs.mkdtempSync(path.join(os.tmpdir(), 'mem-'))); const usual = [{ key: 'a', label: 'input', now: 'usb 5' }], odd = [{ key: 'a', label: 'input', now: 'avb 5' }];
  m.learn(usual, '2026-01-01'); m.learn(usual, '2026-01-02'); assert.equal(m.unusual(odd, '2026-01-04').length, 0);
  m.learn(usual, '2026-01-03'); assert.equal(m.unusual(odd, '2026-01-04').length, 1); assert.equal(m.unusual(usual, '2026-01-04').length, 0);
  m.judge({ id: 'x', title: 't', evidence: 'A' }, 'normal'); assert.equal(m.verdictFor({ id: 'x', evidence: 'A' }), 'normal'); assert.equal(m.verdictFor({ id: 'x', evidence: 'B' }), null); m.close();
});
import { wiringOf, diffWiring, applyDraft, WiringLog } from './lib/wiring.mjs';
test('wiring: a draft tells what would happen and leaves the real state alone', () => {
  const f = frame(3); const before = JSON.stringify(wiringOf(f));
  const bass = applyDraft(f, [{ at: 'c32', n: 21, src: 'avb', to: 21 }]).affected; assert.equal(bass.length, 1); assert.match(bass[0].to, /Click/);
  const right = applyDraft(f, [{ at: 'c32', n: 21, src: 'avb', to: 8 }]).affected; assert.match(right[0].to, /^Bass directly from the 24R/);
  const cut = applyDraft(f, [{ at: 'stage', n: 16, to: 0 }]).affected.map((x) => x.n); assert.deepEqual(cut, [1, 3]); // one drum send feeds two channels
  assert.equal(JSON.stringify(wiringOf(f)), before); assert.throws(() => applyDraft(f, [{ at: 'c32', n: 1, src: 'usb', to: 99 }])); assert.throws(() => applyDraft(f, [{ at: 'main', n: 1, to: 1 }]));
});
test('wiring: history keeps only different, settled patches', () => {
  const w = new WiringLog(fs.mkdtempSync(path.join(os.tmpdir(), 'wire-'))); const t = (s) => new Date(2026, 11, 22, 20, 0, s);
  assert.ok(w.record({ a: '1' }, t(0))); assert.equal(w.record({ a: '1' }, t(5)), null); assert.equal(w.record({ a: '2' }, t(10), { settle: 15000 }), null); assert.equal(w.record({ a: '3' }, t(20), { settle: 15000 }), null);
  assert.equal(w.record({ a: '3' }, t(36), { settle: 15000 }).changes, 1); assert.equal(w.items.length, 2); assert.equal(w.mark(w.items[1].id, true), true); assert.equal(new WiringLog(w.dir).list()[0].good, true);
  assert.deepEqual(diffWiring({ a: '1' }, { a: '3' }), [{ what: 'a', from: '1', to: '3' }]);
});
import { parseMeters } from './lib/ucnet.mjs';
test('meters: a good frame is read, a broken one is ignored', () => {
  const b = Buffer.alloc(20 + 6 + 1 + 6); b.write('UC\0\x01', 0, 'latin1'); b.write('MS', 6); b.write('levl', 12); b.writeUInt16LE(3, 18); [100, 200, 300].forEach((v, i) => b.writeUInt16LE(v, 20 + i * 2)); b[26] = 1; b.writeUInt16BE(0, 27); b.writeUInt16LE(1, 29); b.writeUInt16LE(2, 31);
  assert.deepEqual(parseMeters(b), { 0: [200, 300] }); assert.equal(parseMeters(b.subarray(0, 28)), null); assert.equal(parseMeters(Buffer.from('nonsense')), null);
});
test('24R gone while macOS still says "streaming": AVB is not shown as working', () => {
  const f = frame(3); const s = assess({ ...f, r24: null, c32: { ...f.c32, clock: 0 } }); assert.equal(s.chain.find((n) => n.id === 'avb').level, 'unknown'); assert.notEqual(s.level, 'ok'); assert.equal(s.headline, 'I see only a part of the system');
  assert.equal(assess(f).chain.find((n) => n.id === 'avb').level, 'ok');
});
const play = (n, ch, v = 6000, secs = 5) => { const L = new LevelTracker(n), g = Array(n).fill(0); for (const c of ch) g[c - 1] = v; while (g.length && g.at(-1) === 0) g.pop(); for (let t = 0; t <= secs * 1000; t += 50) L.add({ 0: g, 2: g, 5: g, 6: g }, 1e6 + t); return L.read(1e6 + secs * 1000); };
test('levels: missing channels at the end mean silence, old data means unknown', () => {
  const L = play(32, [4]); assert.equal(L.ch.length, 32); assert.equal(L.ch[3].playing, true); assert.equal(L.ch[31].silent, true); assert.equal(L.ch[31].in, null); assert.equal(Math.round(db(65535)), 0); assert.equal(Math.round(db(6553)), -20);
  const T = new LevelTracker(32); assert.equal(T.read(), null); T.add({ 0: [1] }, 1000); assert.equal(T.read(9000), null);
});
test('levels: says where the sound is lost, and stays silent when it cannot know', () => {
  const f = frame(3), tr = traceChannels(f.c32, f.r24, f.sr); const two = tr.filter((x) => x.stageCh && x.src === 'usb').slice(0, 3); const stage = two.map((x) => x.stageCh);
  const lost = flowOf(tr, play(32, []), play(32, stage)); assert.ok(lost.lost.length >= 3); const s = assess({ ...f, flow: lost }); assert.equal(s.level, 'crit'); assert.equal(s.alerts[0].id, 'signal-lost');
  const fine = flowOf(tr, play(32, tr.map((x) => x.n)), play(32, stage)); assert.equal(fine.lost.length, 0); assert.ok(!assess({ ...f, flow: fine }).alerts.some((a) => a.id.startsWith('signal-lost')));
  const some = flowOf(tr, play(32, tr.map((x) => x.n).filter((n) => n !== two[0].n)), play(32, stage)); assert.deepEqual(some.lost.map((x) => x.n), [two[0].n]); assert.equal(assess({ ...f, flow: some }).alerts.find((a) => a.id === 'signal-lost-some').level, 'warn');
  assert.equal(flowOf(tr, play(32, []), null), null); assert.equal(flowOf(tr, play(32, [], 0, 1), play(32, stage, 6000, 1)), null); assert.deepEqual(flowOf(tr, play(32, []), play(32, [])).lost, []);
});

// --- the way out, the check before a service, "what changed", and access from the church network
import { mainLink } from './lib/sound.mjs';
import { preflight, delayMs } from './lib/preflight.mjs';
import { Baselines, compare } from './lib/baseline.mjs';
import { Access, lanAddresses, sameNet, isLoopback } from './lib/access.mjs';
import { spawn } from 'node:child_process';
const lastFrame = () => frame(R.frames.length - 1);
test('way out: Main of the 24R must take exactly the two AVB channels of the 32', () => {
  const f = lastFrame(); assert.ok(mainLink(f.c32, f.r24)); assert.equal(assess(f).chain.find((n) => n.id === 'out').level, 'ok');
  const own = { ...f, r24: { ...f.r24, main: { ...f.r24.main, external: false } } }; assert.ok(assess(own).alerts.some((a) => a.id === 'r24-main-source' && a.level === 'crit'));
  const same = { ...f, r24: { ...f.r24, main: { ...f.r24.main, avbIn: [11, 11] } } }; assert.ok(!mainLink(same.c32, same.r24));
  const quiet = { ...f, r24: { ...f.r24, main: { ...f.r24.main, mute: true } } }; assert.ok(assess(quiet).alerts.some((a) => a.id === 'r24-main-mute'));
  for (const id of ['venu', 'amps']) assert.equal(assess(f).chain.find((n) => n.id === id).level, 'unknown', 'what is not read is never shown as fine');
});
test('check before a service: says "ready" only for what it sees', () => {
  const f = lastFrame(), S = assess(f); const r = preflight(S, { mac: { ...f.mac, disk: { freeGB: 900 } } }); assert.notEqual(r.verdict, 'bad'); assert.ok(!r.items.some((i) => i.title === 'VENU360'));
  const gone = preflight(assess({ ...f, r24: null }), { mac: f.mac }); assert.ok(['bad', 'unknown'].includes(gone.verdict)); assert.equal(gone.items.find((i) => i.title === 'The open channels reach the hall').state, 'unknown');
  assert.equal(preflight(S, { mac: { disk: { freeGB: 40 } } }).items.find((i) => i.title === 'Space for recording').state, 'look');
  assert.equal(delayMs({ delay: { fixed: 301, rate: 48000 } }, { buffer: 128 }), 11.6); assert.equal(delayMs({}, { buffer: 128 }), null);
});
test('what changed: a baseline finds a changed source and mute, and says when it cannot compare', () => {
  const load = (x) => dropPrivate(flatten(JSON.parse(fs.readFileSync(path.join(HERE, 'replay/snapshots', x), 'utf8')).state.internal)); const fr = R.frames.at(-1); const c32 = load(fr.c32), r24 = load(fr.r24);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-')); const B = new Baselines(dir); assert.equal(B.save({ c32: null, r24: null }), null); const id = B.save({ c32, r24 }); assert.equal(B.list()[0].id, id); assert.equal(B.read('../../etc/passwd'), null);
  assert.deepEqual(compare(B.read(id), { c32, r24 }).changes, []); const c2 = new Map(c32); const m = c2.get('line/ch1/mute'); c2.set('line/ch1/mute', { ...m, value: m.value ? 0 : 1 });
  const d = compare(B.read(id), { c32: c2, r24: null }); assert.equal(d.changes.length, 1); assert.equal(d.changes[0].kind, 'mute'); assert.deepEqual(d.missing, ['24R']); fs.rmSync(dir, { recursive: true });
});
test('access: a code works once, runs out, and guessing is stopped', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nb-')), 'a.json'); let t = 1e12; const A = new Access(f, () => t); const req = (key, ip = '192.168.20.9') => ({ socket: { remoteAddress: ip }, headers: { cookie: `x=1; nb=${key}` } });
  assert.ok(A.pair('000000', 'x').error); const c = A.newCode('view'); const p = A.pair(c.code, 'phone'); assert.equal(A.who(req(p.key)).role, 'view'); assert.ok(A.pair(c.code, 'second').error, 'once only');
  assert.ok(!fs.readFileSync(f, 'utf8').includes(p.key), 'the key itself is not stored'); assert.equal(new Access(f).who(req(p.key)).role, 'view'); assert.equal(A.who(req('A'.repeat(43))), null);
  const late = A.newCode('team'); t += 601000; assert.ok(A.pair(late.code, 'x').error); const g = A.newCode('team'); const bad = g.code === '111111' ? '222222' : '111111'; for (let i = 0; i < 5; i++) A.pair(bad, 'x'); assert.ok(A.pair(g.code, 'x').error, 'burned after 5 wrong tries'); assert.equal(A.newCode('owner'), null);
  A.revoke(p.device.id); assert.equal(A.who(req(p.key)), null); assert.equal(A.who({ socket: { remoteAddress: '127.0.0.1' }, headers: {} }).role, 'owner'); assert.ok(!isLoopback('192.168.20.130'));
  const ifs = { en0: [{ family: 'IPv4', address: '169.254.10.1', netmask: '255.255.0.0' }], en1: [{ family: 'IPv4', address: '192.168.20.130', netmask: '255.255.255.0' }], utun3: [{ family: 'IPv4', address: '10.8.0.2', netmask: '255.255.255.0' }], en5: [{ family: 'IPv4', address: '8.8.8.8', netmask: '255.255.255.0' }] };
  assert.deepEqual(lanAddresses(ifs).map((a) => a.address), ['192.168.20.130']); assert.ok(sameNet('192.168.20.7', ifs.en1[0])); assert.ok(!sameNet('192.168.1.7', ifs.en1[0]));
});
test('web: another device sees nothing without a code, a volunteer sees little, nobody but this Mac gives codes', { skip: !lanAddresses().length }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-')), port = 18000 + Math.floor(Math.random() * 2000), ip = lanAddresses()[0].address; const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(HERE, 'server.mjs'), '--replay', '--lan', '--port', String(port), '--data', dir, '--access', path.join(dir, 'access.json')], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((ok, no) => { p.stdout.once('data', ok); p.once('exit', () => no(new Error('server ended'))); }); await new Promise((r) => setTimeout(r, 400));
    const L = `http://localhost:${port}`, F = `http://${ip}:${port}`; const get = (u, cookie, h = {}) => fetch(u, { redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), ...h } }); const send = (u, b, h = {}) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
    assert.equal((await get(L + '/')).status, 200); assert.equal((await get(F + '/')).headers.get('location'), '/pair'); for (const u of ['/api/state', '/api/params?c=c32&q=mute', '/api/events', '/api/since?id=x']) assert.equal((await get(F + u)).status, 401, u);
    assert.equal((await send(F + '/api/access/code', { role: 'team' })).status, 401); assert.equal((await send(F + '/api/pair', { code: '123456', name: 'x' })).status, 403);
    const join = async (role) => { const c = await (await send(L + '/api/access/code', { role })).json(); const r = await send(F + '/api/pair', { code: c.code, name: role }, { origin: F }); assert.equal(r.status, 200); const k = r.headers.get('set-cookie'); assert.match(k, /HttpOnly; SameSite=Strict/); return k.split(';')[0]; };
    const view = await join('view'), team = await join('team');
    assert.equal((await get(F + '/', view)).headers.get('location'), '/phone'); assert.equal((await get(F + '/api/params?c=c32&q=mute', view)).status, 403); for (const u of ['/api/guide', '/manual?f=x', '/pdfjs/build/pdf.min.mjs', '/api/search?q=x', '/manual.js', '/api/recordings', '/api/versions']) assert.equal((await get(F + u, view)).status, 403, u); const v = await (await get(F + '/api/state', view)).json(); for (const k of ['diary', 'questions', 'devices', 'lan', 'good', 'ears']) assert.equal(v[k], undefined, k);
    assert.equal((await send(F + '/api/judge', { id: 'x', verdict: 'normal' }, { cookie: view })).status, 403);
    const t = await (await get(F + '/api/state', team)).json(); assert.ok(t.diary); assert.equal(t.devices, undefined); assert.equal((await send(F + '/api/access/code', { role: 'team' }, { cookie: team })).status, 403);
    assert.equal((await send(F + '/api/preflight', {}, { cookie: team, origin: 'http://evil.example' })).status, 403); const pre = await (await send(F + '/api/preflight', {}, { cookie: team, origin: F })).json(); assert.ok(pre.items.length > 6);
    assert.equal((await get(F + '/api/guide')).status, 401); const g = await (await get(F + '/api/guide', team)).json(); assert.ok(g.books.length > 30); assert.equal(t.guideKey, g.key); for (const u of ['/manual?f=' + encodeURIComponent('../SKILL.md'), '/manual?f=.', '/manual', '/pdfjs/package.json', '/pdfjs/build/..%2f..%2fpackage.json', '/help/s1/..%2f..%2f..%2fx.htm', '/help/x/a.htm', '/help/s1/Data/Search.js']) assert.equal((await get(F + u, team)).status, 404, u); assert.equal((await get(F + '/help/s1/Content/Introduction.htm', view)).status, 403);
    const have = g.books.find((b) => b.here && b.file); if (have) { const r = await get(F + '/manual?f=' + encodeURIComponent(have.file), team, { range: 'bytes=0-4' }); assert.deepEqual([r.status, await r.text(), r.headers.get('content-length')], [206, '%PDF-', '5']); const far = await get(F + '/manual?f=' + encodeURIComponent(have.file), team, { range: 'bytes=999999999999-' }); assert.equal(far.status, 416); }
    const music = await join('music'); assert.equal((await get(F + '/', music)).headers.get('location'), '/ears'); assert.equal((await get(F + '/ears', music)).status, 200); assert.ok(Array.isArray((await (await get(F + '/api/ears', music)).json()).list)); assert.equal((await get(F + '/api/ears', view)).status, 403); assert.equal((await get(F + '/api/ears')).status, 401);
    for (const u of ['/api/patch', '/api/params?c=r24&q=aux', '/api/guide', '/api/recordings', '/api/versions']) assert.equal((await get(F + u, music)).status, 403, u); const mu = await (await get(F + '/api/state', music)).json(); assert.equal(mu.role, 'music'); for (const k of ['diary', 'questions', 'devices', 'lan', 'rec']) assert.equal(mu[k], undefined, k); for (const u of ['/api/judge', '/api/comment', '/api/watch', '/api/preflight']) assert.equal((await send(F + u, { id: 'x', on: false }, { cookie: music, origin: F })).status, 403, u);
    const st = await (await get(L + '/api/state')).json(); assert.equal(st.devices.length, 3); await send(L + '/api/access/revoke', { id: st.devices.find((d) => d.role === 'team').id }); assert.equal((await get(F + '/api/state', team)).status, 401);
  } finally { p.kill('SIGTERM'); await new Promise((r) => { p.once('exit', r); setTimeout(r, 3000); }); fs.rmSync(dir, { recursive: true, force: true }); }
});

import { LossWatch } from './lib/levels.mjs';
test('levels: one quiet channel is reported only after 20 s, everything at once after 4 s, stage noise never', () => {
  const W = new LossWatch(); const one = { lost: [{ n: 7, name: 'x' }], checked: 5, through: 4, mainLost: false }, none = { ...one, lost: [], through: 5 }; const all = { lost: [1, 2, 3].map((n) => ({ n, name: 'x' })), checked: 3, through: 0, mainLost: false };
  assert.equal(W.update(one, 1e6).lost.length, 0); assert.equal(W.update(one, 1e6 + 10000).lost.length, 0); assert.equal(W.update(none, 1e6 + 12000).lost.length, 0); assert.equal(W.update(one, 1e6 + 14000).lost.length, 0); assert.equal(W.update(one, 1e6 + 33000).lost.length, 0); assert.equal(W.update(one, 1e6 + 34000).lost.length, 1);
  const A = new LossWatch(); assert.equal(A.update(all, 1e6).lost.length, 0); assert.equal(A.update(all, 1e6 + 4000).lost.length, 3); assert.equal(A.update(null, 1e6 + 5000), null); assert.equal(A.update(all, 1e6 + 6000).lost.length, 0);
  const f = frame(3), tr = traceChannels(f.c32, f.r24, f.sr), stage = tr.filter((x) => x.stageCh && x.src === 'usb').slice(0, 3).map((x) => x.stageCh); assert.equal(flowOf(tr, play(32, []), play(32, stage, 100)).lost.length, 0, 'about -56 dB on stage is not a singer');
});

test('comments: kept with the problem, survive a restart, and a solved problem that returns is opened again', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-')); const M = new Memory(dir); const a = { id: 'x', title: 'Something', where: 'here', level: 'warn', evidence: 'saw it' };
  assert.equal(M.comment('x', 'early', 'Mac'), false); M.seen(a); assert.ok(M.comment('x', 'it is from the cable', 'Mac')); assert.equal(M.comment('x', '   ', 'Mac'), false); assert.ok(M.solve('x', 'Mac')); M.close();
  const N = new Memory(dir); assert.equal(N.issues.x.comments[0].text, 'it is from the cable'); assert.equal(N.issues.x.comments[0].evidence, 'saw it'); assert.ok(N.issues.x.solved); N.seen(a); assert.equal(N.issues.x.solved, null); assert.equal(N.issues.x.times, 2); N.close(); fs.rmSync(dir, { recursive: true });
});

import { moved } from './lib/state.mjs';
test('changes: a fader sent again with other rounding is not a move', () => {
  assert.equal(moved({ kind: 'fader', from: 67.773, to: 67.774 }), false); assert.equal(moved({ kind: 'fader', from: 62.4, to: 62.497 }), false); assert.equal(moved({ kind: 'fader', from: 60.25, to: 60.45 }), true);
  assert.equal(moved({ kind: 'mute', from: false, to: true }), true); assert.equal(moved({ kind: 'mute', from: true, to: true }), false); assert.equal(moved({ kind: 'tone' }), true);
});

import { settle } from './lib/memory.mjs';
test('diary: goes on after a restart, across days, without zero bytes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-')); const M = new Memory(dir); const d = (s) => new Date(s);
  M.note('Start', 'yesterday', d('2026-12-22T23:59:00')); M.note('Change', 'SL32, Lili\0\0: fader 71 → 0', d('2026-12-23T18:22:11')); M.note('End', 'The program was stopped.', d('2026-12-23T18:31:54')); M.close();
  const N = new Memory(dir); assert.equal(N.recent.length, 0); assert.equal(N.restore(), 3); N.note('Start', 'again', d('2026-12-23T18:32:00')); assert.deepEqual(N.recent.map((x) => x.kind), ['Start', 'End', 'Change', 'Start']);
  assert.equal(N.recent[2].text, 'SL32, Lili: fader 71 → 0'); assert.equal(N.recent[3].t, +d('2026-12-22T23:59:00')); N.close();
  const text = fs.readFileSync(path.join(dir, 'diary', '2026-12-23.md'), 'utf8'); assert.ok(!text.includes('\0')); assert.equal(text.split('\n').filter((l) => l.startsWith('- **')).length, 3, 'nothing is written twice'); fs.rmSync(dir, { recursive: true });
});
test('diary: a problem that was open before the restart is not new, and is closed only after everything is seen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-')); const M = new Memory(dir); const a = { id: 'a', title: 'A', evidence: '1' }, b = { id: 'b', title: 'B', evidence: '2' }; M.keepOpen(new Map([['a', a], ['b', b]])); M.close();
  const N = new Memory(dir); let open = N.openBefore(); const carried = new Set(open.keys()); assert.equal(open.size, 2); N.close(); fs.rmSync(dir, { recursive: true });
  let r = settle(new Map(), open, carried, false); assert.deepEqual([r.fresh.length, r.gone.length, r.open.size], [0, 0, 2]); r = settle(new Map([['a', a]]), r.open, carried, false); assert.deepEqual([r.fresh.length, r.gone.length, r.open.size], [0, 0, 2]);
  r = settle(new Map([['a', a]]), r.open, carried, true); assert.deepEqual([r.fresh.length, r.gone.map((x) => x.id), r.open.size], [0, ['b'], 1]); r = settle(new Map([['a', a], ['b', b]]), r.open, carried, true); assert.deepEqual(r.fresh.map((x) => x.id), ['b']);
  r = settle(new Map(), r.open, carried, false); assert.equal(r.gone.length, 2, 'later, losing sight is reported as before');
});

import { plain, SOURCES } from './lib/state.mjs';
test('live values: a setting that comes as 4 bytes is read as a number', () => {
  const src = (b) => SOURCES[Math.round(plain(Buffer.from(b)) * 3)]; assert.equal(src([0, 0, 0, 0]), 'analog'); assert.equal(src([171, 170, 170, 62]), 'avb'); assert.equal(src([171, 170, 42, 63]), 'usb'); assert.equal(src([0, 0, 128, 63]), 'sd');
  assert.equal(plain(true), true); assert.equal(plain(0.5), 0.5); assert.equal(plain('Lili'), 'Lili');
});

import vm from 'node:vm'; import { patchOf } from './lib/patch.mjs';
const UI = vm.runInNewContext(fs.readFileSync(path.join(HERE, 'app/patch.js'), 'utf8') + '\n({ pathOf, Patch, paint, tracks, parked, waits, share, plainName })', { esc: (s) => String(s ?? ''), mark: () => '', ResizeObserver: class { observe() {} }, document: { addEventListener() {} } });
test('patch bay: every column counts from 1, and every cable agrees with the traced path', () => {
  const f = frame(3), P = patchOf(f), ids = new Set(P.cols.flatMap((c) => c.groups.flatMap((g) => g.rows.map((r) => r.id)))); const col = (i) => P.cols.find((c) => c.id === i).groups;
  assert.deepEqual(P.cols.map((c) => c.id), ['in', 'r24', 'avb', 'sr', 'usb', 'c32']); assert.deepEqual([col('in')[0].rows.length, col('in')[1].rows.length, col('r24')[0].rows.length, col('avb')[0].rows.length, col('usb')[0].rows.length, col('c32')[0].rows.length], [24, 32, 32, 64, 64, 32]);
  for (const c of P.cols) for (const g of c.groups) g.rows.forEach((r, i) => assert.equal(r.n, i + 1)); for (const l of P.links) assert.ok(ids.has(l.a) && ids.has(l.b), l.a + ' ' + l.b);
  const live = P.links.filter((l) => !l.backup); let n = 0;
  for (const t of traceChannels(f.c32, f.r24, f.sr)) { const on = UI.pathOf(live, 'c32-' + t.n).ids; if (t.rack) { assert.ok(on.has('sr-' + t.rack)); assert.ok(on.has('usb-' + t.input)); } if (t.avbNeeded) assert.ok(on.has('avb-' + t.avbNeeded)); if (t.stageCh) { assert.ok(on.has('r24-' + t.stageCh)); n++; } if (t.origin && !t.origin.back) assert.ok(on.has((t.origin.dev === '24R' ? 'a24-' : 'a32-') + t.origin.input)); }
  assert.ok(n > 15);
});
test('patch bay: a path never goes sideways, missing devices do not break it, the kind of each input is named', () => {
  const L = [{ a: 'x', b: 'y1' }, { a: 'x', b: 'y2' }, { a: 'y1', b: 'z1' }, { a: 'y2', b: 'z2' }]; assert.deepEqual([...UI.pathOf(L, 'y1').ids].sort(), ['x', 'y1', 'z1']); assert.deepEqual([...UI.pathOf(L, 'x').ids].sort(), ['x', 'y1', 'y2', 'z1', 'z2']);
  const f = frame(3); assert.equal(patchOf({ c32: null, r24: null, sr: null }), null); assert.ok(patchOf({ ...f, r24: null }).links.length); assert.ok(patchOf({ ...f, sr: { error: 'x' } }).links.length); assert.ok(patchOf({ ...f, c32: null }).links.length);
  const rows = patchOf(f).cols.at(-1).groups[0].rows; for (const c of f.c32.channels) assert.deepEqual([rows[c.n - 1].src, rows[c.n - 1].lay[2]], [c.src, c.usb]); assert.ok(new Set(rows.map((r) => r.src)).size > 1);
});
test('patch bay: a branch that nobody hears is marked, a click that only goes to the IEM is not', () => {
  const f = structuredClone(frame(3)), P = patchOf(f), row = (Q, id) => Q.cols.flatMap((c) => c.groups.flatMap((g) => g.rows)).find((r) => r.id === id), live = (Q) => Q.links.filter((l) => !l.backup), from = (Q, id) => live(Q).filter((l) => l.a === id);
  for (const l of live(P)) if (l.stop) for (const id of UI.pathOf(live(P), l.b).ids) if (live(P).some((x) => x.a === l.b)) assert.ok(!row(P, id)?.ends || !/^c32/.test(id), l.a + ' ' + l.b); for (const r of P.cols.at(-1).groups[0].rows) assert.ok(!(r.stop && r.ends), r.id);
  const t = P.cols.at(-1).groups[0].rows.find((r) => r.on && r.c && r.ends?.[0] === 'Main'); assert.ok(t); const into = live(P).find((l) => l.b === t.id); assert.ok(!into.stop); assert.equal(t.tag, undefined);
  const c = f.c32.channels[t.n - 1]; Object.assign(c, { toMain: false, subs: [], aux: [], sends: {} }); const Q = patchOf(f); assert.equal(row(Q, t.id).stop, true); assert.equal(live(Q).find((l) => l.b === t.id).stop, true);
  const iem = f.c32.aux.find((x) => !x.group && !x.pair); iem.name = 'Ana IEM'; c.sends = { [iem.n]: 0.5 }; const S = patchOf(f); assert.equal(row(S, t.id).stop, undefined); assert.equal(row(S, t.id).tag, 'IEM'); assert.ok(!live(S).find((l) => l.b === t.id).stop);
  const all = f.r24.channels.find((x) => x.sends && Object.keys(x.sends).length && f.r24.aux.some((a) => /IEM/.test(a.name) && x.sends[a.n])); assert.ok(all); f.r24.avbSend = {}; const N = patchOf(f), r = row(N, 'r24-' + all.n); assert.equal(from(N, r.id).length, 0); if (r.on) { assert.equal(r.tag, 'IEM'); assert.ok(r.c, 'heard in the IEM only: still has a colour'); }
  const old = structuredClone(frame(3)); for (const x of old.r24.channels) delete x.sends; assert.ok(patchOf(old).links.length, 'a state remembered by an older version has no send levels');
});
test('patch bay: crossed links inside a console: what waits is told apart from what plays, and no two turns lie on each other', () => {
  const r = { n: 7, src: 'usb', lay: [7, 33, 39, 0] }; assert.deepEqual([...UI.parked(r)].map((x) => `${x.k} ${x.n}`), ['analog 7', 'avb 33']); assert.deepEqual([...UI.parked({ ...r, gives: { socket: 7 } })].map((x) => x.k), ['avb']); assert.equal(UI.parked({ n: 1, lay: [] }).length, 0); assert.match(UI.waits({ ...r, lost: [5] }).join(' '), /Analog 7, Network 33.*AVB 5/);
  const rows = patchOf(frame(3)).cols.find((c) => c.id === 'r24').groups[0].rows; for (const x of rows) if (x.src !== 'sd' && x.n > 2) assert.equal(x.lay[3], 0, 'the 24R has two SD tracks: "2" on every channel is nobody\'s choice');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, list = Array.from({ length: 60 }, (_, i) => ({ y1: Math.floor(rnd() * 64) * 29, y2: (i % 32) * 29, thin: i % 3 === 0 })), w = UI.tracks(list, 29), far = list.filter((x) => x.t !== undefined); assert.ok(far.length > 40); assert.ok(w > 0);
  for (const [i, a] of far.entries()) { assert.ok(a.t + a.need <= w); for (const b of far.slice(i + 1)) if (a.lo <= b.hi && b.lo <= a.hi) assert.ok(a.t + a.need <= b.t || b.t + b.need <= a.t, 'two turns on one track'); }
});

import { ClickTempo, TapLog, tapMs, nearest } from './lib/tempo.mjs';
test('tempo: found from a 20-per-second meter to better than 1%, silence and speech are not a click', () => {
  const run = (ms, secs = 14) => { const C = new ClickTempo(); let r; for (let t = 1e6; t < 1e6 + secs * 1000; t += 50) { const from = (t - 50 - 1e6) / ms, to = (t - 1e6) / ms; C.add(ms && Math.floor(to) > Math.floor(from) ? 5000 : 0, t); r = C.read(t); } return r; };
  for (const ms of [333, 375.5, 461.5, 600, 1000]) { const r = run(ms); assert.equal(r.state, 'steady', String(ms)); assert.ok(Math.abs(r.ms - ms) / ms < 0.01, ms + ' → ' + r.ms); } assert.equal(run(0).state, 'silent'); assert.equal(new ClickTempo().read().state, 'none');
  const C = new ClickTempo(); let next = 1e6, r; const gaps = [310, 720, 180, 950, 400, 610, 230, 840]; let i = 0; for (let t = 1e6; t < 1e6 + 12000; t += 50) { const hit = t >= next; if (hit) next += gaps[i++ % gaps.length] + i * 7; C.add(hit ? 5000 : 0, t); r = C.read(t); assert.notEqual(r.state, 'steady'); }
});
test('tempo: a tapped delay is put beside the click, also when the click starts later', () => {
  assert.ok(Math.abs(tapMs(0.24274274706840515) - 487) < 1); assert.deepEqual([nearest(390, 400).name, nearest(205, 400).name, nearest(300, 400).name, nearest(610, 400).name], ['1 beat', 'half a beat', 'three quarters of a beat', 'a beat and a half']);
  const L = new TapLog(); L.tap(390, 1e6); assert.equal(L.update({ state: 'silent' }, 1e6 + 5000).length, 0); const [x] = L.update({ state: 'steady', ms: 400 }, 1e6 + 20000); assert.deepEqual([x.click, x.off, x.pct, x.name, x.open], [400, -10, -2.5, '1 beat', false]); assert.equal(L.update({ state: 'steady', ms: 300 }, 1e6 + 30000).length, 0);
  L.tap(500, 2e6); const [y] = L.update({ state: 'silent' }, 2e6 + 91000); assert.equal(y.click, null); assert.equal(y.open, false);
});

test('patch bay: a socket of the 32 sent over the network while its channel plays USB, and a digital send that only comes back', () => {
  const f = structuredClone(frame(3)), P = patchOf(f), row = (c, n) => P.cols.find((x) => x.id === c).groups[0].rows[n - 1]; const s4 = P.links.find((l) => l.b === 'r24-4');
  assert.deepEqual([s4.a, s4.kind, s4.via, s4.by], ['a32-4', 'avb', 4, 4]); assert.deepEqual(row('c32', 4).gives, { socket: 4, avb: 4, to: 4, name: 'S4' }); assert.equal(row('c32', 4).src, 'usb');
  f.c32.channels[3].send = 'digital'; const Q = patchOf(f); assert.ok(!Q.links.some((l) => l.b === 'r24-4')); assert.equal(Q.cols[1].groups[0].rows[3].back, 4); assert.equal(Q.cols[5].groups[0].rows[3].gives, undefined);
});
test('patch bay: one colour from the socket to the 32, different for every sound, grey when the path is not whole', () => {
  const f = frame(3), P = patchOf(f), live = P.links.filter((l) => !l.backup), rows = P.cols.at(-1).groups[0].rows; const of = {}; let n = 0;
  for (const r of rows) { if (!r.on) continue; const { ids, cables } = UI.pathOf(live, r.id), roots = [...ids].filter((x) => /^a(24|32)-/.test(x)); const cs = new Set([...cables].map((i) => live[i].c)); assert.equal(cs.size, 1, r.id); const c = [...cs][0]; if (!roots.length) { assert.equal(c, 0); continue; } assert.ok(c); assert.equal(roots.length, 1, r.id + ' ' + roots); of[c] ??= roots[0]; assert.equal(of[c], roots[0], 'one colour, one socket'); n++; }
  assert.ok(n > 20); assert.equal(new Set(Object.values(of)).size, Object.keys(of).length); const look = new Set(Array.from({ length: 32 }, (_, i) => UI.paint(i + 1))); assert.equal(look.size, 32);
});

import { Versions, stamp } from './lib/version.mjs';
test('new version: offered only when complete, and a change of the screen alone does not need a stop', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ver-')); for (const s of ['lib', 'ui']) fs.mkdirSync(path.join(d, s)); const put = (f, t) => fs.writeFileSync(path.join(d, f), t); put('server.mjs', '1'); put('lib/a.mjs', '1'); put('ui/index.html', '1');
  const V = new Versions(d); let n = 1; const release = (note) => { put('version.json', JSON.stringify({ ...stamp(d), note })); fs.utimesSync(path.join(d, 'version.json'), ++n, n); };
  assert.equal(V.look(), false); release('same'); V.look(); assert.equal(V.offer, null); put('ui/index.html', '2'); assert.equal(V.look(), false); assert.equal(V.offer, null, 'not offered before the release'); release('screen'); assert.equal(V.look(), true); assert.deepEqual([V.offer.kind, V.offer.note], ['ui', 'screen']); const was = V.v; V.takeUi(); assert.notEqual(V.v, was); assert.equal(V.offer, null); assert.equal(V.v, stamp(d).v);
  put('lib/a.mjs', '2'); release('code'); put('lib/a.mjs', '3'); assert.equal(V.look(), false); assert.equal(V.offer, null, 'half copied'); release('code'); assert.equal(V.look(), true); assert.equal(V.offer.kind, 'full'); fs.rmSync(d, { recursive: true });
});

import { BlackBox, pack, unpack, day } from './lib/blackbox.mjs';
test('black box: a level comes back to a tenth of a dB, silence and "no data" are different, a restart goes on', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) <= 0.06, a + ' ' + b); const s = pack([65535, 6553.5, 0, 700, 0, 0]); assert.equal(s.length, 8); near(unpack(s, 0), 0); near(unpack(s, 1), -20); assert.equal(unpack(s, 2), null); near(unpack(s, 3), 20 * Math.log10(700 / 65535)); assert.equal(unpack(s, 5), null);
  for (let v = 1; v < 65536; v += 7) near(unpack(pack([0, v]), 1), 20 * Math.log10(v / 65535)); assert.equal(pack([0, 0]), '');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'box-')), T = new Date(2026, 11, 23, 23, 59, 30).getTime(), row = (i, v) => { const r = Array(32).fill(0); r[i] = v; return r; };
  let B = new BlackBox(d); B.name(['x'], ['y'], T); for (let i = 0; i < 60 * 20; i++) { const t = T + i * 50; B.add('r24', { 0: row(22, i % 20 === 7 ? 6553 : 900) }, t); if (t < T + 20000) B.add('c32', { 0: row(10, 3000), 6: [] }, t); } B.close(); B.flush();
  assert.deepEqual(fs.readdirSync(d).sort(), ['2026-12-23.jsonl', '2026-12-24.jsonl']); B = new BlackBox(d); const r = B.read(T, T + 60000, ['a23', 'b11', 'a1']); assert.equal(r.rows.length, 60); assert.equal(r.step, 1000); assert.deepEqual(r.names, { r24: ['x'], c32: ['y'] });
  for (const x of r.rows) { near(x[1], -20); assert.equal(x[3], null); } near(r.rows[5][2], 20 * Math.log10(3000 / 65535)); assert.equal(r.rows[40][2], 'no data');
  B.packOld(T + 3600000); assert.deepEqual(fs.readdirSync(d).sort(), ['2026-12-23.jsonl.gz', '2026-12-24.jsonl']); assert.deepEqual(B.read(T, T + 60000, ['a23', 'b11', 'a1']), r); assert.equal(B.read(T, T + 60000, ['a23'], 6).rows.length, 6);
  const Q = new BlackBox(d); for (let i = 0; i < 40 * 20; i++) Q.add('r24', { 0: [10] }, T + 864e5 + i * 50); Q.close(); assert.equal(Q.lines.length, 4, 'a quiet hall: one line in 10 s'); const full = new BlackBox(d); for (let i = 0; i < 101 * 20; i++) for (const [id, g] of [['r24', { 0: Array(32).fill(3000), 1797: [9, 9] }], ['c32', { 0: Array(32).fill(3000), 6: Array(32).fill(3000), 1797: [9, 9] }]]) full.add(id, g, T + i * 50);
  const size = full.lines.reduce((n, l) => n + l[1].length + 1, 0) / full.lines.length * 3600 / 1e6; assert.ok(size < 1, size + ' MB an hour'); fs.rmSync(d, { recursive: true });
});

import { unzip, songOf, saidWay, wrongWay, waysOf, best, StudioWatch, recordings } from './lib/studio.mjs'; import { recording } from './lib/patch.mjs'; import zlib from 'node:zlib';
const zipOf = (files) => { const parts = [], dir = []; let at = 0; for (const [name, text] of Object.entries(files)) { const n = Buffer.from(name), raw = Buffer.from(text), d = zlib.deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(8, 8); h.writeUInt32LE(d.length, 18); h.writeUInt16LE(n.length, 26); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42); parts.push(h, n, d); dir.push(c, n); at += 30 + n.length + d.length; } const D = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(D.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, D, e]); };
const songFiles = (ins, outs, device = 'StudioOne Inputs') => { const ch = (k, l, i) => `<Audio${k}Channel name="c" label="${l.replace(/>/g, '&gt;')}" mute="0">\n<UID x:id="uniqueID" uid="{${k}${i}}"/></Audio${k}Channel>`, port = (k, dir) => ([l, ...n], i) => (n.length ? `<PortAssignment name="{${k}${i}}">${n.map((x, j) => `<Association key="${n.length > 1 ? 'LR'[j] : 'M'}" value="{D}/${dir}${String(x - 1).padStart(2, '0')}"/>`).join('')}</PortAssignment>` : `<PortAssignment name="{${k}${i}}"/>`);
  return { 'Devices/audiomixer.xml': outs.map((o, i) => ch('Output', o[0], i)).join('') + ins.map((o, i) => ch('Input', o[0], i)).join('') + '<AudioTrackChannel label="T"><UID x:id="uniqueID" uid="{T}"/><Connection x:id="destination" objectID="{Output0}/Input" friendlyName="x"/></AudioTrackChannel>', 'Devices/audioiomanager.xml': `<AudioIOAssignment deviceID="{Z}" deviceName="Друго"><Attributes x:id="inputs"></Attributes></AudioIOAssignment><AudioIOAssignment deviceID="{D}" deviceName="${device}"><Attributes x:id="inputs">${ins.map(port('Input', 'AudioOutput')).join('')}</Attributes><Attributes x:id="outputs">${outs.map(port('Output', 'AudioInput')).join('')}</Attributes></AudioIOAssignment>`, 'big.bin': 'x'.repeat(5000) }; };
test('Studio One: outputs and inputs are read from a song, and nothing is written to it', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'song-')), f = path.join(d, 'Песен & 1.song'), g = path.join(d, 'old.song'), prefs = path.join(d, 'recent'); fs.writeFileSync(f, zipOf(songFiles([['Жана AVB', 1], ['Keys', 11, 12], ['Voice AVB>SR>SL32', 36], ['LIVE YT']], [['Main', 61, 62], ['Nothing']]))); fs.writeFileSync(g, zipOf(songFiles([], [], 'Studio 24c')));
  fs.writeFileSync(prefs, [g, f, '/missing.song'].map((x) => `<a url="file://${x.replace('&', '&amp;')}"/>`).join('')); const before = fs.readFileSync(f), m = fs.statSync(f).mtimeMs; let got; const W = new StudioWatch((s) => { got = s; }, prefs); W.look();
  assert.equal(got.name, 'Песен & 1'); assert.deepEqual(got.songs.map((x) => x.on), [true]); assert.deepEqual(got.ins.map((x) => x.ports), [[{ leg: 'M', avb: 1 }], [{ leg: 'L', avb: 11 }, { leg: 'R', avb: 12 }], [{ leg: 'M', usb: 12 }], []]); assert.equal(got.ins[2].name, 'Voice AVB>SR>SL32'); assert.deepEqual(got.outs.map((x) => [x.tracks, x.ports.map((p) => p.usb)]), [[1, [37, 38]], [0, []]]);
  assert.ok(before.equals(fs.readFileSync(f))); assert.equal(fs.statSync(f).mtimeMs, m); assert.throws(() => unzip(Buffer.from('not a zip but something quite different'), [])); assert.equal(songOf('', ''), null); fs.rmSync(d, { recursive: true });
});
test('Studio One: says where it can be heard without mixing with SuperRack, and what will not be recorded', () => {
  const f = frame(3), song = { name: 'x', savedAt: 1, ...songOf(...['Devices/audioiomanager.xml', 'Devices/audiomixer.xml'].map((k) => songFiles([['Жана AVB', 1], ['Voice AVB>SR>SL32', 3], ['LIVE YT']], [['Main', 61, 62], ['On a taken path', 25]])[k])) };
  const ways = waysOf(f.c32, f.sr), busy = new Set(f.sr.racks.flatMap((r) => r.out.map((x) => x.usb))); for (const w of ways) assert.equal(!!w.by, w.usb.some((k) => busy.has(k)), w.id); const top = best(ways, f.c32).map((id) => ways.find((w) => w.id === id)); assert.ok(top.length); assert.ok(top.every((w) => !w.by)); assert.deepEqual(top[0].usb, [37, 38]);
  const plain = patchOf(f), p = patchOf({ ...f, song }); const bare = (x) => JSON.parse(JSON.stringify({ cols: x.cols, links: x.links }, (k, v) => (['ends', 'tag', 'stop'].includes(k) ? undefined : v))); assert.deepEqual(bare(p), bare(plain), 'the picture of a service stays the same, only a recording counts as an end'); assert.ok(p.s1.links.some((l) => l.a === 's1o-1' && l.b === 'usb-37')); assert.equal(p.s1.heard[1][0].name, 'On a taken path');
  const r = recording(song, f), joro = r.rows.find((x) => x.raw.includes('Жана AVB')); assert.ok(joro); assert.deepEqual(r.loose, ['LIVE YT']); const down = { ...f, c32: { ...f.c32, channels: f.c32.channels.map((c) => (c.n === joro.n ? { ...c, fader: 0 } : c)) } }; assert.ok(recording(song, down).rows.some((x) => x.n === joro.n && x.raw.includes('Жана AVB')), 'a lowered fader does not hide a channel from the list'); assert.ok(r.rows.every((x) => !x.stage || ['analog', 'digital'].includes(x.send))); assert.equal(r.wrong[0][0], 'Voice AVB>SR>SL32'); assert.equal(saidWay('Voice AVB>SR>SL32').words, 'after AVB, SuperRack and SL32'); assert.equal(saidWay('Main L/R'), null); assert.equal(wrongWay({ name: 'Voice AVB>SR>SL32', ports: [{ usb: 12 }] }), null);
  UI.Patch.mount({ addEventListener() {} }, { addEventListener() {} }); for (const m of ['service', 'studio', 'all']) { UI.Patch.data = p; UI.Patch.mode = m; UI.Patch.compose(); const ids = new Set(UI.Patch.cols.flatMap((c) => c.groups.flatMap((g) => g.rows.map((x) => x.id)))); for (const l of UI.Patch.L) assert.ok(ids.has(l.a) && ids.has(l.b), m + ' ' + l.a + ' ' + l.b); }
});

test('cables: the way out goes through the groups to the Main and back to the 24R, and says so when it is broken', () => {
  const f = structuredClone(frame(3)), P = patchOf(f), M = P.main; assert.equal(M.ok, true); assert.deepEqual(M.avb, [11, 12]); assert.deepEqual(P.wait, []); assert.ok(Object.keys(M.ch).length > 15, 'most channels reach the Main, straight or through a group'); assert.ok(Object.values(M.ch).flat().includes('VOX SubG')); assert.ok(!Object.values(M.ch).flat().some((x) => /^Ax \d/.test(x)));
  const off = structuredClone(f); for (const a of off.c32.aux) a.toMain = false; for (const a of off.c32.sub) a.toMain = false; assert.ok(Object.values(patchOf(off).main.ch).every((x) => !x.length), 'a group that does not go to the Main is no way out');
  const box = { addEventListener() {} }; UI.Patch.mount(box, box); UI.Patch.data = P; UI.Patch.mode = 'service'; UI.Patch.compose(); const way = UI.Patch.way('a24-13'); assert.ok(way.ids.has('m24-1')); assert.ok(way.ids.has('m32-1')); assert.ok(UI.Patch.L.some((l) => l.main));
  f.r24.main.avbIn = [13, 14]; const bad = patchOf(f); assert.equal(bad.main.ok, false); UI.Patch.data = bad; UI.Patch.compose(); assert.ok(!UI.Patch.L.some((l) => l.main)); assert.ok(UI.Patch.cols.find((c) => c.id === 'r24').groups.at(-1).rows[0].problem); assert.ok(!UI.Patch.way('a24-13').ids.has('m24-1'));
  assert.deepEqual(patchOf({ ...f, r24: null, sr: { error: 'x' } }).wait, ['24R', 'SuperRack']);
});

import { MutedWatch, StereoWatch, stereoPairs } from './lib/levels.mjs';
const LV = (o, main = null) => ({ full: true, main, ch: Array.from({ length: 32 }, (_, i) => ({ n: i + 1, playing: !!o[i + 1], strong: !!o[i + 1], in: o[i + 1] ?? null })) });
test('a voice in a closed microphone is told after 4 s, but not while the band plays', () => {
  const f = structuredClone(frame(3)), tr = traceChannels(f.c32, f.r24, f.sr), x = tr.find((t) => t.stageCh && t.active); x.mute = true; const w = new MutedWatch(), at = (t, main) => w.update({ trace: tr, c32: f.c32, L32: LV({}, main), L24: LV({ [x.stageCh]: -20 }) }, t);
  assert.equal(at(0, null).voices.length, 0); assert.deepEqual(at(5000, null).voices, [{ n: x.n, name: x.name, why: 'the channel is muted' }]); assert.equal(at(6000, -20).voices.length, 0, 'loud Main: a spare microphone near the band'); assert.equal(at(7000, null).voices.length, 0, 'counts again from the start');
  assert.equal(w.update({ trace: tr, c32: f.c32, L32: null, L24: LV({}) }), null, 'no levels, no opinion');
});
test('a band that plays into a muted group is told; one instrument is not a band', () => {
  const f = structuredClone(frame(3)); for (const g of [...f.c32.aux, ...f.c32.sub]) if (g.group || f.c32.sub.includes(g)) g.mute = true; const tr = traceChannels(f.c32, f.r24, f.sr), M = patchOf(f).main.ch, by = tr.filter((t) => t.active && t.stageCh && M[t.n]?.length); assert.ok(by.length >= 2);
  const same = by.filter((t) => M[t.n][0] === M[by[0].n][0]), w = new MutedWatch(), go = (list, t) => w.update({ trace: tr, c32: f.c32, L32: LV({}), L24: LV(Object.fromEntries(list.map((z) => [z.stageCh, -20]))) }, t); assert.ok(same.length >= 2); assert.ok(new Set(same.map((z) => z.stageCh)).size >= 2);
  go(same, 0); assert.equal(go(same, 9000).bands.length, 0); assert.ok(go(same, 11000).bands.some((b) => M[same[0].n][0].startsWith(b.name))); assert.ok(go(same.slice(0, 1), 12000).bands.every((b) => b.who.length >= 2));
});
test('left and right: 5 dB for a minute is told, a normal drift is not, and it ends below 3 dB', () => {
  const f = frame(3), P = stereoPairs(f.r24, f.sr); assert.ok(P.some((p) => p.l === 23 && p.r === 24), 'the piano'); const p = [{ id: 'k', name: 'Keys', l: 23, r: 24 }], w = new StereoWatch(); let t = 0, out; const run = (n, l, r) => { for (let i = 0; i < n; i++) out = w.update(p, LV({ 23: l, 24: r }), t += 2000); return out; };
  assert.deepEqual(run(10, -20, -26), [], 'too little time'); assert.equal(run(10, -20, -26)[0].off, 6); assert.equal(run(40, -20, -24).length, 1, 'still on until it is clearly better'); assert.deepEqual(run(40, -20, -22), []); assert.deepEqual(run(40, -20, -23), [], 'a drift up to 3 dB is normal');
});
test('sermon: many muted groups are one quiet line, one muted group is a warning', () => {
  const f = structuredClone(frame(3)), ids = (x) => assess(x).alerts.map((a) => a.id); const names = f.c32.aux.filter((a) => /sub ?g|drms|acc/i.test(a.name)); assert.ok(names.length >= 3); names[0].mute = true; assert.ok(ids(f).some((i) => i.startsWith('group-'))); assert.ok(!ids(f).includes('sermon'));
  for (const g of names) g.mute = true; const L = assess(f).alerts; assert.equal(L.find((a) => a.id === 'sermon')?.level, 'info'); assert.ok(!L.some((a) => a.id.startsWith('group-')));
});
test('graph: before and after, pauses left out, missing seconds are not silence', () => {
  const G = vm.runInNewContext(fs.readFileSync(path.join(HERE, 'app/graph.js'), 'utf8') + '\n({ compare, median })', {}); const rows = []; for (let i = 0; i < 60; i++) rows.push([i * 1000, i % 7 === 0 ? 'no data' : i % 5 === 0 ? null : i < 30 ? -20 : -26]);
  assert.deepEqual({ ...G.compare(rows, 1, 30000) }, { before: -20, after: -26 }); assert.deepEqual({ ...G.compare(rows, 1, 0) }, { before: null, after: -26 });
});

import { diaryLines } from './lib/diary.mjs';
test('diary: a sermon is one line, mixing is one line, one move keeps its own', () => {
  const N = { 'aux/ch3': 'VOX SubG', 'aux/ch4': 'Ax 4', 'aux/ch5': 'INST SubG', 'aux/ch6': 'Ax 6', 'aux/ch7': 'DRMS', 'sub/ch1': 'BASS Sub', 'line/ch7': 'Dimcho', 'line/ch8': 'Jana', 'line/ch23': 'Keys', 'line/ch19': 'Bobo Clean' }, go = (l) => diaryLines(l, (s) => N[s] || s, 'SL32'), m = (strip, to) => ({ kind: 'mute', strip, path: strip + '/mute', from: !to, to }), f = (strip, from, to) => ({ kind: 'fader', strip, path: strip + '/volume', from, to });
  assert.deepEqual(go(['aux/ch3', 'aux/ch4', 'aux/ch5', 'aux/ch6', 'aux/ch7', 'sub/ch1'].map((s) => m(s, true))), ['SL32: muted together groups: VOX SubG, INST SubG, DRMS, BASS Sub (sermon mode)']);
  assert.deepEqual(go([m('aux/ch3', true), m('aux/ch4', true)]), ['SL32, VOX SubG: mute off → on']);
  assert.deepEqual(go([f('line/ch7', 60, 55.4), f('line/ch8', 50, 52), f('line/ch23', 0, 40)]), ['SL32, faders: Dimcho 60 → 55.4, Jana 50 → 52, Keys 0 → 40']); assert.equal(go([f('line/ch7', 60, 55)])[0], 'SL32, Dimcho: fader 60 → 55');
  assert.equal(go([{ kind: 'source', strip: 'line/ch19', path: 'line/ch19/inputsrc', from: 2 / 3, to: 1 / 3 }])[0], 'SL32, Bobo Clean: input USB → network'); assert.match(go([m('aux/ch3', true), { kind: 'scene', strip: 'presets/loaded_scene_title', to: 'Service' }])[0], /scene.*Service/); assert.deepEqual(go([]), []); N['line/ch17'] = N['line/ch18'] = 'iMac'; assert.deepEqual(go([f('line/ch17', 31, 25), f('line/ch18', 31, 25)]), ['SL32, iMac: fader 31 → 25'], 'a stereo pair is one line'); assert.deepEqual(go([{ kind: 'clock', strip: 'stageboxsetup/avb_clockstatus', path: 'stageboxsetup/avb_clockstatus', from: 1, to: 0.5 }]), ['SL32: AVB clock 1 → 0.5']);
});
test('cables: every cable knows which measured channel tells that it carries sound', () => {
  const F = vm.runInNewContext(fs.readFileSync(path.join(HERE, 'app/patch.js'), 'utf8') + '\n({ feeds })', { ResizeObserver: class { observe() {} }, document: { addEventListener() {} } }).feeds, P = patchOf(frame(3)), L = P.links.filter((l) => !l.backup), by = F(L);
  for (const [i, l] of L.entries()) { if (/^r24-/.test(l.a)) assert.ok(by[i].includes(l.a), l.a); if (/^c32-/.test(l.b)) assert.ok(by[i].includes(l.b), l.b); if (/^sr-/.test(l.b)) assert.ok(by[i].every((x) => x.startsWith('r24-')), 'before the rack: the 24R'); if (/^sr-/.test(l.a)) assert.ok(by[i].every((x) => x.startsWith('c32-')), 'after the rack: the 32'); }
});

import { Known, wiresOf, differ, placeOf } from './lib/known.mjs';
const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'known-')); return { d, k: new Known(path.join(d, 'last.json'), d) }; };
test('known: the first state is accepted, a moved cable is asked once, "we did it" makes it normal', () => {
  const { d, k } = fresh(), { c32 } = frame(3), T = 1e12; const see = (m, t) => { k.see('c32', m, t); return k.check('c32', m, t, { settle: 15000 }); };
  assert.deepEqual(see(c32, T), []); assert.match(see(c32, T + 15000)[0], /took the present/); assert.equal(k.waiting().length, 0);
  const m = structuredClone(c32); m.channels[4].usb = m.channels[4].usb === 9 ? 10 : 9; m.channels[4].fader = 1; assert.deepEqual(see(m, T + 20000), []); assert.equal(see(m, T + 36000).length, 1); assert.deepEqual(see(m, T + 60000), []);
  const [q] = k.waiting(); assert.equal(q.list.length, 1); assert.equal(q.list[0].row, 'c32-5'); assert.match(q.list[0].what, /^channel 5.*input$/);
  assert.match(k.answer(q.id, q.rev + 1, true, '', 'Mac').error, /something else/); assert.equal(k.answer(q.id, q.rev, true, 'a new microphone', 'Mac').ok, true); assert.equal(k.waiting().length, 0);
  const again = new Known(path.join(d, 'last.json'), d); assert.equal(again.changes[0].answer.why, 'a new microphone'); again.see('c32', m, T + 9e5); assert.deepEqual(again.check('c32', m, T + 9e5), []); fs.rmSync(d, { recursive: true });
});
test('known: "not us" stays marked until it goes back; a fader or a mute is never a question', () => {
  const { d, k } = fresh(), { r24 } = frame(3); const see = (m, t) => { k.see('r24', m, t); return k.check('r24', m, t); }; see(r24, 1); const live = structuredClone(r24); for (const c of live.channels) { c.mute = !c.mute; c.fader = 3; } assert.deepEqual(see(live, 2), []);
  const m = structuredClone(r24); m.channels[2].send = m.channels[2].send === 'analog' ? 'digital' : 'analog'; see(m, 3); const [q] = k.waiting(); assert.equal(q.list[0].risky, true); k.answer(q.id, q.rev, false, '', 'Mac'); assert.equal(k.waiting().length, 1); assert.deepEqual(see(structuredClone(m), 4), []);
  assert.equal(assess({ ...frame(3), changes: k.waiting() }).alerts.find((a) => a.id === 'change-r24').level, 'warn'); assert.match(see(r24, 5)[0], /back to the usual/); assert.equal(k.waiting().length, 0); fs.rmSync(d, { recursive: true });
});
test('known: another scene with the same connections is only noted, with other connections it is asked and named', () => {
  const { d, k } = fresh(), { c32 } = frame(3); const see = (m, t) => { k.see('c32', m, t); return k.check('c32', m, t); }; see(c32, 1);
  const b = { ...structuredClone(c32), scene: 'Sermon' }; assert.match(see(b, 2)[0], /the same/); assert.equal(k.waiting().length, 0);
  const x = { ...structuredClone(c32), scene: 'Another' }; x.channels[0].src = x.channels[0].src === 'usb' ? 'analog' : 'usb'; see(x, 3); const [q] = k.waiting(); assert.equal(q.place, placeOf('c32', x)); assert.ok(q.usual); assert.match(see(c32, 4)[0], /back to the usual/); see(x, 5); assert.equal(k.changes.length, 1, 'the same difference is not a second question'); assert.equal(k.waiting()[0].times, 2);
  k.answer(q.id, q.rev, true, '', 'Mac'); see(c32, 6); assert.deepEqual(see(x, 7), []); assert.equal(k.waiting().length, 0); fs.rmSync(d, { recursive: true });
});
test('known: a device that is off keeps its last picture, also after a restart, and a snapshot can stand in for it', () => {
  const { d, k } = fresh(), f = frame(3); k.see('r24', f.r24, 5); k.save(); const n = new Known(path.join(d, 'last.json'), d), all = n.all({ c32: f.c32, r24: null, sr: { error: 'x' }, song: null }); assert.deepEqual(all.r24, JSON.parse(JSON.stringify(f.r24))); assert.ok(patchOf(all).cols[1].groups[0].rows.length);
  const e = fresh(); assert.equal(e.k.seed('r24', path.join(HERE, 'replay/snapshots')), true); assert.equal(e.k.last.r24.model.channels.length, 32); assert.equal(e.k.seed('r24', path.join(HERE, 'replay/snapshots')), false); e.k.see('r24', f.r24, 9); assert.deepEqual(differ('r24', wiresOf('r24', e.k.last.r24.model), wiresOf('r24', f.r24), f.r24), []); for (const x of [d, e.d]) fs.rmSync(x, { recursive: true });
});

import { Guide, parse, pages, matches, BOOKS, WEB, helpFile, helpPage, topics, table } from './lib/guide.mjs';
import { Rest } from './lib/rest.mjs';
test('guide: a rule is read whole, a wrong page or an unknown book is left out', () => {
  const [r] = parse('## Group\n### Trial rule\n**When:** crackles, clicks\n**Sign:** clock-*, rate\n**Attention:** only look\n1. First `this`.\n2. Then that.\n**Why:** Because.\n**Page:** console 113, there is no such 7, switch\n**See:** [site](https://example.org/a) [bad](javascript:alert)\n');
  assert.deepEqual([r.group, r.title, r.care, r.steps, r.alerts], ['Group', 'Trial rule', 'look', ['First this.', 'Then that.'], ['clock-*', 'rate']]); assert.deepEqual(r.pages, [{ book: 'console', page: 113 }, { book: 'switch' }]); assert.deepEqual(r.links, [{ text: 'site', url: 'https://example.org/a' }]);
  assert.equal(parse('### Other\n1. x\n### Trial rule\n1. y')[1].id, r.id, 'the name of a rule does not depend on its place'); assert.ok(matches('clock-*', 'clock-c32') && !matches('rate', 'rates')); assert.deepEqual(pages('UC 5.1 2'), [{ book: 'UC 5.1', page: 2 }]);
});
test('guide: the rules are complete, point to real books and answer everyday words', () => {
  const g = new Guide(path.join(HERE, '..')), R = g.read(), text = fs.readFileSync(g.from, 'utf8'); if (!R.some((r) => r.when)) return; assert.ok(R.length >= 12); assert.equal(new Set(R.map((r) => r.id)).size, R.length);
  for (const r of R) { assert.ok(r.steps.length && r.when && (r.pages.length || r.links.length), r.title); } for (const l of text.split('\n').filter((x) => x.startsWith('**Page:**'))) assert.deepEqual(pages(l.replace(/^\*\*[^*]+\*\*/, '')).filter((p) => p.bad), [], l);
  const first = (q) => R.find((r) => r.id === g.search(q)[0])?.title; assert.equal(first('feedback'), 'Feedback'); assert.equal(first('no sound'), 'No channel on the SL32 moves'); assert.equal(first('crackles'), 'Breaks up, crackles, clicks'); assert.deepEqual(g.search('zzz'), []);
  for (const id of ['signal-lost', 'avb-errors', 'usb-missing', 'superrack-off', 'main-mute', 'r24-main-mute', 'fx-mute', 'phantom', 'clock-c32', 'sip']) assert.ok(g.for(id).length, `no rule for ${id}`);
  assert.equal(g.path('../SKILL.md'), null); assert.ok(g.path(BOOKS['console'].file)); if (fs.existsSync(path.join(HERE, '../manuals'))) assert.deepEqual(g.books().filter((b) => b.file && !b.here).map((b) => b.id), [], 'a manual from the list is missing');
});
test('guide: the Studio One manual opens by chapter, without scripts, and nothing outside its folder', () => {
  assert.deepEqual(pages('Studio One 5 Mixing_Down, Studio One 5, console 9'), [{ book: 'Studio One 5', topic: 'Mixing_Down' }, { book: 'Studio One 5' }, { book: 'console', page: 9 }]);
  for (const bad of ['../../../../../x.htm', '/etc/passwd', 'Data/Search.js', 'Content/x.htm/../../../../a.htm', '']) assert.equal(helpFile('s1', bad), null, bad); assert.equal(helpFile('constructor', 'a.htm'), null); assert.ok(helpFile('s1', 'Content/a b/c.htm').startsWith(WEB.s1));
  const h = helpPage('<script src="a.js">\n</script><p>x</p><a class="k" href="https://a.example/">a</a><a href="b.htm">b</a>'); assert.ok(!/<script/i.test(h)); assert.match(h, /<a target="_blank" rel="noopener noreferrer" class="k"/); assert.match(h, /<a href="b.htm">/);
  if (fs.existsSync(WEB.s1)) { const T = topics('s1'); assert.ok(T.length > 150); assert.equal(new Set(T.map((x) => x.f)).size, T.length); for (const r of new Guide(path.join(HERE, '..')).read()) for (const p of r.pages) if (p.topic) assert.ok(T.some((x) => x.id === p.topic), `${r.title}: ${p.topic}`); }
});
test('guide: a file that is just being saved leaves the old rules', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-')), f = path.join(d, 'library/guide.md'); fs.mkdirSync(path.dirname(f)); fs.writeFileSync(f, '### A\n1. one\n'); const g = new Guide(d); assert.equal(g.read(1e6).length, 1); const k = g.key;
  fs.writeFileSync(f, ''); fs.utimesSync(f, 1, 1); assert.equal(g.read(2e6).length, 1); fs.writeFileSync(f, '### A\n1. one\n### B\n1. two\n'); assert.equal(g.read(Date.now() + 3e6).length, 2); assert.notEqual(g.key, k); fs.rmSync(d, { recursive: true });
});
test('solo in place: told as urgent, and silent when it is off', () => { const f = frame(3); assert.equal(f.c32.sip, false); assert.equal(assess(f).alerts.some((a) => a.id === 'sip'), false); assert.equal(assess({ ...f, c32: { ...f.c32, sip: true } }).alerts.find((a) => a.id === 'sip').level, 'crit'); });
test('stopped with the button: the last picture survives a restart, and is gone after the start', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-')), f = path.join(d, 'x/off.json'), r = new Rest(f), c32 = frame(3).c32; assert.equal(r.off, null); r.stop('Mac', { c32, r24: null, mac: {}, sr: null, song: null }, { c32: new Map([['a', { value: 1 }], ['b', { value: {} }]]), r24: null }, null, 1000);
  const n = new Rest(f); assert.deepEqual(n.off, { at: 1000, by: 'Mac' }); const p = n.picture(); assert.deepEqual(p.now.c32, JSON.parse(JSON.stringify(c32))); assert.deepEqual([...p.flats.c32.keys()], ['a']); assert.equal(n.start(1000 + 26 * 60000), 26); assert.equal(new Rest(f).off, null); fs.rmSync(d, { recursive: true });
});
// A song with tracks: [name, input 1.., output 1..], 0 = not connected.
const withTracks = (list, ins, outs) => { const z = songFiles(ins, outs), rows = list.map(([name, i, o], k) => `<AudioTrackChannel name="t" label="${name}" mute="0">\n<UID x:id="uniqueID" uid="{Track${k}}"/>${i ? `<Connection x:id="recordPort" objectID="{Input${i - 1}}/x"/>` : ''}${o ? `<Connection x:id="destination" objectID="{Output${o - 1}}/x"/>` : ''}</AudioTrackChannel>`).join(''); return { ...z, 'Devices/audiomixer.xml': z['Devices/audiomixer.xml'].replace(/<AudioTrackChannel[\s\S]*?<\/AudioTrackChannel>/g, '') + rows }; };
const TAKES = withTracks([['Жана', 1, 1], ['No input', 0, 1], ['Click', 2, 0], ['', 3, 1]], [['Жана AVB', 1], ['Click AVB', 3], ['LIVE YT']], [['Main', 61, 62], ['Other', 25]]), songWith = () => ({ name: 'x', savedAt: 1, ...songOf(TAKES['Devices/audioiomanager.xml'], TAKES['Devices/audiomixer.xml']) });
test('Studio One: every track knows its input and its output, and a recording is not taken for playing', () => {
  const song = songWith(); assert.deepEqual(song.tracks, [{ n: 1, name: 'Жана', in: 1, out: 1, armed: false }, { n: 2, name: 'No input', in: 0, out: 1, armed: false }, { n: 3, name: 'Click', in: 2, out: 0, armed: false }, { n: 4, name: '', in: 3, out: 1, armed: false }]); assert.ok([...song.ins, ...song.outs].every((x) => !('uid' in x)));
  const p = patchOf({ ...frame(3), song }), T = p.s1.tracks; assert.deepEqual(T.map((t) => [!!t.rec, !!t.plays]), [[true, true], [false, true], [true, false], [false, true]], 'an input that is not connected gives no recording');
  const take = p.s1.inner.filter((l) => l.kind === 'take'), play = p.s1.inner.filter((l) => l.kind === 'play'); assert.ok(take.every((l) => l.a.startsWith('s1i-') && l.pb.endsWith('#in'))); assert.ok(play.every((l) => l.b.startsWith('s1o-') && l.pa.endsWith('#out'))); assert.deepEqual([...new Set(play.map((l) => l.a))], ['s1t-1', 's1t-2', 's1t-4']);
  UI.Patch.mount({ addEventListener() {} }, { addEventListener() {} }); for (const m of ['service', 'studio', 'all']) { UI.Patch.data = p; UI.Patch.mode = m; UI.Patch.compose(); const ids = new Set(UI.Patch.cols.flatMap((c) => c.groups.flatMap((g) => g.rows.map((x) => x.id)))); for (const l of UI.Patch.L) assert.ok(ids.has(l.a) && ids.has(l.b), `${m} ${l.a} ${l.b}`); assert.equal([...ids].some((x) => x.startsWith('s1t-')), m !== 'service', m); }
});
test('cables: the new page also works with the old program behind it, which knows no tracks', () => {
  const p = patchOf({ ...frame(3), song: songWith() }); delete p.s1.tracks; delete p.s1.inner; for (const m of ['service', 'studio', 'all']) { UI.Patch.data = p; UI.Patch.mode = m; UI.Patch.compose(); const ids = new Set(UI.Patch.cols.flatMap((c) => c.groups.flatMap((g) => g.rows.map((x) => x.id)))); for (const l of UI.Patch.L) assert.ok(ids.has(l.a) && ids.has(l.b), `${m} ${l.a} ${l.b}`); } assert.ok(UI.Patch.record(null).length);
});
test('cables: a device is one frame, input first and output last, and between two frames a number meets the same number', () => {
  const p = patchOf({ ...frame(3), song: songWith() }), want = { service: ['a24', 'r24', 'avb', 'sri', 'sr', 'usb', 'a32', 'c32', 'o32'], studio: ['r24', 'avb', 's1i', 's1t', 's1o', 'usb', 'a32', 'c32', 'o32'], all: ['a24', 'r24', 'avb', 's1i', 's1t', 's1o', 's1u', 'sri', 'sr', 'usb', 'a32', 'c32', 'o32'] };
  for (const [m, cols] of Object.entries(want)) { UI.Patch.data = p; UI.Patch.mode = m; UI.Patch.compose(); assert.deepEqual([...UI.Patch.cols].map((c) => c.id), cols, m); }
  UI.Patch.mode = 'service'; UI.Patch.compose(); const level = [...UI.Patch.L].filter((l) => /^avb-/.test(l.a) && /^sri-/.test(l.b)); assert.ok(level.length > 10); for (const l of level) assert.equal(l.a.split('-')[1], l.b.split('-')[1]);
});
test('cables: the width is shared by need: first what must be read, whole names or none, the rest where it can grow; too narrow means scrolling', () => {
  const parts = () => [{ min: 100, more: [[1, 50]] }, { min: 40, more: [[2, 30, 1]] }, { min: 20, more: [[1, 50]], grow: 1 }], w = (width) => { const p = parts(), t = UI.share(p, width); return [t, ...p.map((x) => x.w)]; };
  assert.deepEqual(w(100), [160, 100, 40, 20], 'never below the smallest'); assert.deepEqual(w(210), [210, 125, 40, 45], 'the first need is shared evenly'); assert.deepEqual(w(289), [289, 150, 40, 99], 'a name that does not fit whole is left out, its place is not lost'); assert.deepEqual(w(400), [400, 150, 70, 180]);
});
test('cables: a name is found in both alphabets', () => { for (const [a, b] of [['Димитър', 'Dimitar'], ['Жана', 'Jana'], ['Йордан', 'Jordan'], ['Соня', 'Sonya']]) assert.equal(UI.plainName(a), UI.plainName(b), a); assert.notEqual(UI.plainName('Лили'), UI.plainName('Ема')); });
test('recording: says before the start what will be silent', () => {
  UI.Patch.data = patchOf({ ...frame(3), song: songWith() }); const all = (room) => [...UI.Patch.record(room)].map((x) => [...x]), by = (L, t) => L.find((x) => x[1] === t); let L = all(null);
  assert.deepEqual(by(L, 'Tracks with an input'), ['ok', 'Tracks with an input', '2 of 4']); assert.equal(by(L, 'Tracks without sound')[0], 'warn'); assert.match(by(L, 'Tracks without sound')[2], /No input, № 4\./); assert.ok(!L.flat().join(' ').includes('[object')); assert.equal(by(L, 'Space on the disk'), undefined, 'says nothing about what it does not know');
  assert.equal(by(all({ free: 20, hours: 2, n: 2 }), 'Space on the disk')[0], 'warn'); assert.deepEqual(by(all({ free: 1427, hours: 114.2, n: 24 }), 'Space on the disk'), ['ok', 'Space on the disk', '1.4 TB, about 114 hours with 24 tracks.']);
  const none = songWith(); none.tracks.forEach((t) => { t.in = 0; }); UI.Patch.data = patchOf({ ...frame(3), song: none }); assert.equal(by(all(null), 'Tracks with an input')[0], 'crit');
});
test('recordings: takes are grouped by the minute they end, the length comes from the file, and nothing in the folder is touched', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-')), wav = (f, sec, at) => { const h = Buffer.alloc(44), n = sec * 1000; h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8, 'latin1'); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(500, 24); h.writeUInt32LE(1000, 28); h.write('data', 36, 'latin1'); h.writeUInt32LE(n, 40); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.concat([h, Buffer.alloc(n)])); fs.utimesSync(f, at, at); };
  const t0 = 1800000000; wav(path.join(d, 'Media/Жана.wav'), 30, t0); wav(path.join(d, 'Media/Клик.wav'), 20, t0 + 20); wav(path.join(d, 'Media/Стар.wav'), 5, t0 - 86400); wav(path.join(d, 'Rec Nov/Media/x.wav'), 7, t0 - 9e6); fs.writeFileSync(path.join(d, 'Песен.song'), 'x'); fs.writeFileSync(path.join(d, 'Media/broken.wav'), 'not a sound'); fs.utimesSync(path.join(d, 'Media/broken.wav'), t0 - 5e5, t0 - 5e5); fs.mkdirSync(path.join(d, 'Cache')); fs.writeFileSync(path.join(d, 'Cache/y.wav'), 'x');
  const seen = () => fs.readdirSync(d, { recursive: true }).sort().map((f) => { const x = fs.statSync(path.join(d, f)); return [f, x.size, x.mtimeMs, x.ino]; }), before = seen(), r = recordings(d, (t0 + 30) * 1000);
  assert.deepEqual(r.takes.map((t) => [t.files, t.sec, t.now]), [[2, 30, true], [1, 5, false], [1, null, false]]); assert.deepEqual(r.folders.map((f) => [f.name, f.files]), [['Rec Nov', 1]]); assert.equal(recordings(d, (t0 + 3600) * 1000).takes[0].now, false); assert.deepEqual(seen(), before); assert.deepEqual(recordings(path.join(d, 'missing')).takes, []); fs.rmSync(d, { recursive: true });
});
test('versions: the table is read as plain words', () => { const t = '## Other\n| a |\n## The list and more\nwords\n| What | We have |\n|---|---|\n| **Console** | `2.8` [see](https://x) |\n| Switch | ❓ |\n## Then\n| no |\n'; assert.deepEqual(table(t, 'The list'), [['What', 'We have'], ['Console', '2.8 see'], ['Switch', 'not known']]); assert.deepEqual(table(t, 'Missing'), []); });
test('five places: every page has exactly one place, nothing of the old menu is lost, old addresses still open', () => {
  const html = fs.readFileSync(path.join(HERE, 'ui/index.html'), 'utf8'), from = html.indexOf('const TABS ='), P = vm.runInNewContext(html.slice(from, html.indexOf('placeOf =', from)).replace(/,\s*$/, ';') + '\n({ TABS, PLACES })', {}), tabs = Object.keys(P.TABS), placed = Object.values(P.PLACES).flatMap((x) => [...x[1]]), pages = [...html.matchAll(/<div data-tab="(\w+)"/g)].map((m) => m[1]);
  assert.equal(Object.keys(P.PLACES).length, 5); assert.deepEqual([...placed].sort(), [...tabs].sort()); assert.deepEqual([...pages].sort(), [...tabs].sort()); for (const old of ['now', 'check', 'wires', 'levels', 'tempo', 'diary', 'help', 'ask', 'deep', 'devices']) assert.ok(tabs.includes(old), old); assert.ok(!Object.keys(P.PLACES).some((k) => tabs.includes(k)), 'a place and a page never share an address');
  const ids = [...html.matchAll(/\sid="([\w-]+)"/g)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length, 'no id stands twice'); for (const id of new Set([...html.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]))) assert.ok(ids.includes(id) || html.includes(`id="${id}"`), id); for (const m of html.matchAll(/data-go="(\w+)"/g)) assert.ok(tabs.includes(m[1]), m[1]);
});
import { planOf, ranges, layout, orderOk } from './lib/plan.mjs'; import { senderOf, joinedOf } from './lib/mac.mjs'; import { heardFrom } from './lib/state.mjs'; import { parseList } from './lib/ucnet.mjs'; import { macHeard } from './lib/patch.mjs';
const PART = { avb: { name: 'Audio iMac:Ethernet', uid: 'AAA:0xb1:0x0009:0x0000', 'channels-in': 24, 'channels-out': 24, drift: 0 }, usb: { name: 'StudioLive 32', uid: 'AppleUSBAudioEngine:PreSonus:StudioLive 32:X:1,2', 'channels-in': 64, 'channels-out': 64, drift: 1 }, mac: { name: 'iMac Speakers', uid: 'BuiltInSpeakerDevice', 'channels-in': 0, 'channels-out': 2, drift: 1 } };
const joinedBy = (o) => joinedOf(Object.fromEntries(Object.entries(o).map(([name, [clock, ...parts]], i) => [`MetaDevice.~:AMS2_Aggregate:${i}`, { name, master: clock && PART[clock].uid, subdevices: parts.map((p) => PART[p]) }]))), streamsNow = [0, 1, 2].map((i) => ({ id: `000a92000024000${i}`, streaming: true, ...senderOf(`000a92000024000${i}`) })), MACNOW = () => ({ devices: [{ name: 'SR3', rate: 48000 }, { name: 'StudioLive 32', rate: 48000 }, { name: 'Audio iMac:Ethernet', rate: 48000 }], streams: streamsNow, aggs: joinedBy({ SR3: ['avb', 'avb', 'usb'], 'StudioOne Inputs': [null, 'avb', 'usb', 'mac'] }) });
test('diagram: who sends each stream, and which 8 channels a console listens to, also when the other one is off', () => {
  assert.deepEqual(streamsNow.map((s) => [s.from, s.send]), [['r24', 1], ['r24', 2], ['r24', 3]]); assert.deepEqual(senderOf('ffffffffffff0001'), {});
  const on = ['None', ...[1, 9, 17].map((n) => `StudioLive 24R:Send ${n}-${n + 7}`)]; assert.deepEqual([0, 1 / 3, 2 / 3, 1].map((value) => heardFrom({ value, strings: on })), [{ who: '', send: 0 }, { who: 'r24', send: 1 }, { who: 'r24', send: 2 }, { who: 'r24', send: 3 }]);
  assert.deepEqual(heardFrom({ value: 1, strings: ['None', '0x000A92FFFE000024:1 (offline)'] }), { who: 'r24', send: 2 }); assert.deepEqual(heardFrom({ value: 1, strings: ['None', '0xAAAAAAAAAAAA0000:0'] }), { who: 'mac', send: 1 });
  for (const e of [undefined, { value: 0.5 }, { value: 0.4, strings: on }, { value: 1, strings: [] }]) assert.equal(heardFrom(e), null, 'a value without its list is not guessed');
});
test('live lists: a changed list of choices is read, a strange packet is not', () => {
  assert.deepEqual(parseList(Buffer.from('stageboxsetup.avb_src_1_8\0\0\0None\nStudioLive 24R:Send 1-8\n\0')), { name: 'stageboxsetup/avb_src_1_8', strings: ['None', 'StudioLive 24R:Send 1-8'] }); assert.equal(parseList(Buffer.from('')), null); assert.equal(parseList(Buffer.from('\0abc')), null); assert.equal(parseList(Buffer.from('<x>\0abc')), null);
});
test('diagram: SR3 is 1-24 AVB and 25-88 USB both ways, and another order is told', () => {
  const [sr3, s1] = MACNOW().aggs; assert.deepEqual(layout(sr3).map((p) => [p.kind, p.in, p.out]), [['avb', [1, 24], [1, 24]], ['usb', [25, 88], [25, 88]]]); assert.deepEqual(layout(s1).at(-1).out, [89, 90]); assert.ok(orderOk(sr3)); const turned = joinedBy({ SR3: ['usb', 'usb', 'avb'] }); assert.equal(orderOk(turned[0]), false);
  assert.ok(planOf({ ...frame(3), mac: { ...MACNOW(), aggs: turned } }).warn.some((x) => /another order/.test(x))); assert.deepEqual(joinedOf(null), []); assert.deepEqual(ranges([{ g: 1, who: 'r24', send: 1 }, { g: 2, who: 'r24', send: 2 }, { g: 3, who: 'r24', send: 5 }]).map((r) => [r.from, r.to, r.sfrom, r.sto]), [[1, 16, 1, 16], [17, 24, 33, 40]]);
});
test('diagram: there and back are different lanes, the way through SuperRack is whole, what nobody uses is told', () => {
  const p = planOf({ ...frame(3), song: null, mac: MACNOW() }), rows = Object.fromEntries(p.boxes.flatMap((b) => b.rows.map((r) => [r.id, r]))); for (const l of p.lines) assert.ok(rows[l.a] && rows[l.b], `${l.a} ${l.b}`); assert.equal(Object.keys(rows).length, p.boxes.reduce((n, b) => n + b.rows.length, 0)); assert.deepEqual(p.warn, []);
  const next = (id) => p.lines.filter((l) => l.a === id && l.n !== 0).map((l) => l.b), chain = ['r24.out.avb.1', 'mavb.in.avb.1', 'agg0.in.avb.1', 'sr.in.avb.1', 'sr.out.usb.1', 'agg0.out.usb.25', 'musb.out.usb.1', 'c32.in.usb.1']; for (let i = 1; i < chain.length; i++) assert.ok(next(chain[i - 1]).includes(chain[i]), chain[i]);
  assert.equal(rows['mavb.out.avb.1'].note, 'nobody listens to it'); assert.ok(rows['sr.in.usb.1'].free && rows['sr.out.avb.1'].free); assert.ok(!next('r24.out.avb.1').includes('mavb.out.avb.1'));
  assert.equal(planOf({ c32: null, r24: null }), null); const bare = planOf({ ...frame(3), mac: {} }); assert.deepEqual(bare.boxes.map((b) => b.id), ['r24', 'c32'], 'without the Mac only the consoles');
  const f = frame(3); f.r24.hears = undefined; const old = planOf({ ...f, mac: MACNOW() }); assert.ok(!old.boxes.find((b) => b.id === 'r24').rows.some((r) => r.side === 'in')); assert.equal(old.boxes.find((b) => b.id === 'mavb').rows.find((r) => r.side === 'out').note, 'I do not know who listens to it', 'not known is not the same as nobody');
});
test('a sound that only passes the socket of another channel is one unbroken way and is said so', () => {
  const p = patchOf(frame(3)), box = { addEventListener() {} }; UI.Patch.mount(box, box); UI.Patch.data = p; UI.Patch.mode = 'service'; UI.Patch.compose(); const by = p.links.find((l) => /^a32-/.test(l.a) && /^r24-/.test(l.b)); assert.ok(by); const L = [...UI.Patch.L], go = L.find((l) => l.a === by.a && l.b === `o32-${by.via}`); assert.equal(go.pass, `c32-${by.by}`); assert.ok(!L.some((l) => l.a === by.a && l.b === `c32-${by.by}`), 'it does not enter the channel');
  const way = UI.Patch.way(by.a); assert.ok(way.ids.has(by.b) && way.ids.has(`o32-${by.via}`)); const text = UI.Patch.trail(way).replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); assert.match(text, new RegExp(`input ${by.a.slice(4)} .*the socket of channel ${by.by} .*AVB ${by.via} .*24R channel ${by.b.slice(4)} `)); assert.ok(!/undefined|NaN/.test(text)); assert.match(UI.Patch.legend(), /only passes/);
  for (const m of ['service', 'all']) { UI.Patch.mode = m; UI.Patch.compose(); for (const r of UI.Patch.cols.flatMap((c) => c.groups.flatMap((g) => g.rows))) if (UI.Patch.L.some((l) => l.a === r.id || l.b === r.id)) assert.ok(!/undefined|NaN/.test(UI.Patch.trail(UI.Patch.way(r.id))), r.id); }
});
test('in-ear mixes stand on the 24R as ends: a mix shows its channels, a channel its mixes, and an older program without them still draws', () => {
  const p = patchOf(frame(3)); assert.ok(p.ears.length > 5); const e = p.ears.find((x) => x.from.length > 2), ch = e.from[0]; UI.Patch.data = p; UI.Patch.mode = 'service'; UI.Patch.compose(); assert.deepEqual([...UI.Patch.way(`ear-${e.n}`).sends].map((s) => s.ch), [...e.from]); assert.ok(UI.Patch.way(`r24-${ch}`).ids.has(`ear-${e.n}`)); assert.equal(UI.Patch.way(`ear-${e.n}`).sums.length, 0);
  const rows = UI.Patch.cols.find((c) => c.id === 'avb').groups; assert.equal(rows.at(-1).title, 'IEM'); assert.equal(rows.at(-1).rows.length, p.ears.length); UI.Patch.mode = 'studio'; const { ears, ...old } = p; UI.Patch.data = old; UI.Patch.mode = 'service'; UI.Patch.compose(); assert.ok(!UI.Patch.cols.find((c) => c.id === 'avb').groups.some((g) => g.title === 'IEM')); assert.equal([...UI.Patch.way('r24-1').sends].length, 0);
});
test('gate closed is said only when nothing comes out, and only when the console tells the level after the gate', () => {
  const read = (g) => { const L = new LevelTracker(); for (let i = 0; i < 100; i++) L.add(g, 1e6 + i * 50); return L.read(1e6 + 99 * 50).ch[0].gated; };
  assert.equal(read({ 0: [9000], 2: [0], 6: [0] }), true); assert.equal(read({ 0: [9000], 2: [9000], 6: [4000] }), false); assert.equal(read({ 0: [9000], 6: [4000] }), false); assert.equal(read({ 0: [9000], 6: [0] }), false); assert.equal(read({ 0: [9000], 2: [0], 6: [4000] }), false);
});
test('channel by channel: a channel straight from the network also tells which channel of the 24R it is', () => {
  const f = frame(3), t = traceChannels(f.c32, f.r24, f.sr).find((x) => x.src === 'avb' && x.direct); assert.ok(t); assert.equal(t.direct.ch, f.r24.avbSend[t.input]); assert.equal(t.direct.name, f.r24.channels[t.direct.ch - 1].name); assert.equal(t.stageCh, undefined);
});
test('together: one sound lights in Studio One and on the consoles at once, from whichever side it is chosen, but not its neighbours', () => {
  const p = patchOf({ ...frame(3), song: songWith() }), box = { addEventListener() {} }; UI.Patch.mount(box, box); UI.Patch.data = p; UI.Patch.mode = 'all'; UI.Patch.compose(); const L = [...UI.Patch.L], ids = [...new Set(L.flatMap((l) => [l.a, l.b]))]; const both = new Set();
  for (const id of ids.filter((x) => /^(c32|s1i)-/.test(x))) { const w = UI.Patch.way(id), has = (k) => [...w.ids].some((x) => x.startsWith(k)); const src = [...w.ids].filter((x) => /^r24-/.test(x)); if (src.length !== 1) continue; const from = UI.Patch.way(src[0]); if (id.startsWith('s1i-')) { for (const x of from.ids) if (!x.startsWith('ear-')) assert.ok(w.ids.has(x), `${id} ${x}`); both.add('s1'); } else if ([...from.ids].some((x) => x.startsWith('s1i-'))) { assert.ok(has('s1i-'), id); assert.equal([...w.ids].filter((x) => /^c32-/.test(x)).length, 1, id); both.add('c32'); } }
  assert.deepEqual([...both].sort(), ['c32', 's1']);
});
test('SuperRack: a rack that takes from USB or sends over AVB is not lost, and "nobody hears it" only when nobody does', () => {
  const f = frame(3), add = { rack: 30, name: 'Trial', in: [{ usb: 7, leg: 0 }], out: [{ avb: 3, leg: 0 }], plugins: [] }; f.sr = { ...f.sr, racks: [...f.sr.racks, add] }; const p = patchOf(f); assert.deepEqual(p.side.usbIn.map((x) => [x.n, x.rack]), [[7, 'sr-30']]); assert.ok(p.side.usbIn[0].from.includes('on the SL32')); assert.deepEqual(p.side.avbOut.map((x) => [x.n, x.to.length]), [[3, 0]]);
  for (const side of [p.side, undefined]) { UI.Patch.data = { ...p, side }; UI.Patch.mode = 'service'; UI.Patch.compose(); const ids = new Set(UI.Patch.cols.flatMap((c) => c.groups.flatMap((g) => g.rows.map((x) => x.id)))); for (const l of UI.Patch.L) assert.ok(ids.has(l.a) && ids.has(l.b), `${l.a} ${l.b}`); assert.equal(ids.has('sru-7') && ids.has('sra-3'), !!side); if (side) assert.ok(UI.Patch.L.find((l) => l.b === 'sra-3').stop); }
  const heard = { ...f.c32, hears: [...f.c32.hears.slice(0, 7), { who: 'mac', send: 1 }] }; assert.deepEqual(macHeard(heard, 3), [59]); heard.channels = f.c32.channels.map((c) => (c.n === 6 ? { ...c, src: 'avb', avb: 59 } : c)); const q = patchOf({ ...f, c32: heard }); assert.deepEqual(q.side.avbOut[0].to, ['SL32, channel 6']); assert.ok(!q.cols.find((c) => c.id === 'sr').groups[0].rows[29].stop);
  assert.equal(planOf({ ...f, mac: MACNOW() }).boxes.find((b) => b.id === 'sr').rows.filter((r) => r.free).length, 0);
});
test('joined devices are only read: the settings file of macOS goes to the program as text and is never written', () => { const s = fs.readFileSync(path.join(HERE, 'lib/mac.mjs'), 'utf8'), line = s.split('\n').find((l) => l.includes('/usr/bin/plutil')); assert.match(line, /'-convert', 'json', '-o', '-'/); assert.equal((s.match(/plutil/g) || []).length, 1); });

// ---------- in by a bus -> channel -> out by a bus: detours, recordings, in-ear mixes ----------
test('loops: a sound that comes back to its own channel is found once, a detour and a clean socket are not a circle', async () => {
  const { loopsOf } = await import('./lib/loops.mjs'); const ch = (n, x) => ({ n, name: `c${n}`, src: 'analog', send: 'digital', ...x });
  const c32 = { channels: [ch(1, { src: 'usb', usb: 9 }), ch(2, { src: 'usb', usb: 5 })], usbSend: { 1: 1, 2: 2 }, avbSend: {}, returns: [] }, r24 = { channels: [ch(1)], avbSend: { 1: 1 }, main: {} }, sr = (racks) => ({ racks });
  assert.equal(loopsOf({ c32, r24, sr: sr([{ rack: 1, in: [{ avb: 1 }], out: [{ usb: 9 }] }]) }).length, 0);
  assert.equal(loopsOf({ c32, r24, sr: sr([{ rack: 1, in: [{ usb: 2 }], out: [{ usb: 9 }] }]) }).length, 0, 'out of one channel and back into another');
  const own = loopsOf({ c32, r24, sr: sr([{ rack: 1, in: [{ usb: 1 }], out: [{ usb: 9 }] }]) }); assert.equal(own.length, 1); assert.deepEqual(own[0].ids.sort(), ['c32-1', 'sr-1']); assert.match(own[0].text, /USB 1 → rack 1 → USB 9 → channel 1/);
  const clean = { ...c32, channels: [ch(1, { src: 'usb', usb: 9, send: 'analog' }), c32.channels[1]] }; assert.equal(loopsOf({ c32: clean, r24, sr: sr([{ rack: 1, in: [{ usb: 1 }], out: [{ usb: 9 }] }]) }).length, 0, 'only the socket goes out');
});
test('recording: a track with many plug-ins keeps its input, and a mix is told by its name', async () => {
  const { tracksOf, sameName } = await import('./lib/record.mjs'); const io = songFiles([['Preacher/Speaker AVB', 13], ['LIVE YT', 63, 64], ['Main L/R', 87, 88]], [['Main', 61, 62]])['Devices/audioiomanager.xml'];
  const input = (l, i) => `<AudioInputChannel label="${l}"><UID x:id="uniqueID" uid="{Input${i}}"/></AudioInputChannel>`, track = (l, i, armed, fx = '') => `<AudioTrackChannel label="${l}"><UID x:id="uniqueID" uid="{T${i}}"/>${fx}<Connection x:id="recordPort" objectID="{Input${i}}/Output"><Attributes x:id="data" recordArmed="${armed}" monitorActive="1"/></Connection></AudioTrackChannel>`;
  const song = songOf(io, ['Preacher/Speaker AVB', 'LIVE YT', 'Main L/R'].map(input).join('') + track('Preacher/Speaker', 0, 1, '<Attributes name="FX01"/>'.repeat(900)) + track('Live L/R', 1, 1) + track('Main L/R', 2, 0));
  assert.deepEqual(song.tracks.map((x) => [x.in, x.armed]), [[1, true], [2, true], [3, false]]);
  const T = tracksOf(song, { r24: { avbSend: { 13: 13 }, channels: [...Array(12).fill({}), { name: 'Senn HH' }] }, c32: { usbSend: { 39: 40, 40: 41, 63: 64, 64: 65 }, channels: [], aux: [{ n: 1, name: 'Live 32' }, { n: 2, name: 'Live 32' }] } });
  assert.deepEqual(T.map((x) => x.say), ['ok', 'ok', 'ok']); assert.deepEqual(T.map((x) => x.legs.map((l) => l.name)), [['Senn HH'], ['Live 32', 'Live 32'], ['Main L', 'Main R']]); assert.ok(T.slice(1).every((x) => x.legs.every((l) => !l.ch && l.mix)));
  assert.equal(sameName('Crowd L', 'CROWD R AVB'), 0.5, 'one side alone still counts');
});
test('recording: a track that takes another sound than its name says is told, with the track that already has it', async () => {
  const { tracksOf, sameName, writtenBy } = await import('./lib/record.mjs');
  assert.equal(sameName('Соня К', 'Sonia K'), 1); assert.equal(sameName('Соня К', 'Соня М. AVB'), 0.5); assert.equal(sameName('Track 3', 'Bass'), null); assert.equal(sameName('EL. ACC', 'Соня К. AVB'), 0);
  const song = { ins: [{ n: 1, name: 'Соня К. AVB', ports: [{ avb: 18 }] }, { n: 2, name: 'Bass', ports: [{ usb: 3 }] }, { n: 3, name: 'Empty', ports: [] }], tracks: [{ n: 1, name: 'Соня К', in: 1 }, { n: 2, name: 'EL. ACC', in: 1 }, { n: 3, name: 'Bass', in: 2 }, { n: 4, name: 'Preacher/Speaker', in: 3 }, { n: 5, name: '', in: 0 }] };
  const T = tracksOf(song, { r24: { avbSend: { 18: 3 }, channels: [{}, {}, { name: 'Sonia K' }] }, c32: { usbSend: { 3: 1 }, channels: [{ name: 'Bass' }] } });
  assert.deepEqual(T.map((t) => t.say), ['ok', 'wrong', 'ok', 'none', 'empty']); assert.deepEqual(T[1].twin, { n: 1, name: 'Соня К' }); assert.deepEqual(T[1].legs, [{ bus: 'avb', n: 18, con: 'r24', ch: 3, name: 'Sonia K' }]);
  assert.deepEqual(writtenBy([{ name: 'Preacher_Speaker(2).wav' }, { name: 'Bass.wav' }, { name: 'other.wav' }], T).map((t) => t.n), [4, 3]); assert.equal(tracksOf(song)[0].legs[0].con, undefined, 'the consoles may be off');
});
test('recording: while it runs, a track that stopped growing and a track that listens to the wrong place are told', async () => {
  const { RecordWatch } = await import('./lib/record.mjs'); const w = new RecordWatch(20000), t0 = 1e12, file = (n) => ({ name: `${n}.wav`, born: t0 - 60000 }), lev = (silent, playing) => ({ n: 0, silent, playing, strong: playing });
  const tracks = [{ n: 1, name: 'Bass', legs: [{ con: 'r24', ch: 1 }] }, { n: 2, name: 'Keys', legs: [{ con: 'r24', ch: 3 }] }], r24 = { channels: [{ n: 1, name: 'Ch 1' }, { n: 2, name: 'Bass' }, { n: 3, name: 'Keys' }] }, L24 = { ch: [lev(true, false), lev(false, true), lev(false, true)] }, both = [file('Bass'), file('Keys')];
  let r = w.update({ takes: { at: 1, files: both }, tracks, r24, L24, disk: { freeGB: 1000 } }, t0); assert.equal(r.since, t0 - 60000); assert.deepEqual([r.playing, r.known, r.apart.length], [1, 2, 0]); assert.ok(r.disk.hours > 900);
  r = w.update({ takes: { at: 1, files: both }, tracks, r24, L24 }, t0 + 21000); assert.deepEqual(r.apart, [{ n: 1, name: 'Bass', con: 'r24', ch: 2 }]);
  r = w.update({ takes: { at: 2, files: [file('Keys')] }, tracks, r24, L24 }, t0 + 60000); assert.equal(r.gone.length, 0, 'one look is not enough'); r = w.update({ takes: { at: 3, files: [file('Keys')] }, tracks, r24, L24 }, t0 + 120000); assert.deepEqual(r.gone, [{ n: 1, name: 'Bass' }]);
  assert.equal(w.update({ takes: { at: 4, files: [] } }), null); assert.equal(w.since, 0);
});
test('reminder: a band that plays for a minute without a recording is told, and it stops with a recording, "later" or "not today"', async () => {
  const { RecordReminder } = await import('./lib/remind.mjs'); const M = 60000, t0 = new Date(2026, 11, 25, 10, 0).getTime(), band = ['Ema', 'Bass', 'Keys'], file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'remind-')), 'x.json'), run = (r, from, to, o) => { let d = null; for (let t = from; t <= to; t += 2000) d = r.update({ band, writing: 0, studio: true, looked: t - ((t - t0) % M), ...o }, t); return d; };
  let r = new RecordReminder(file); assert.equal(run(r, t0, t0 + M - 2000), null, 'not before a minute'); let d = run(r, t0 + M, t0 + M); assert.deepEqual([d.turn, d.since, d.names.length, d.studio], [1, t0, 3, true]);
  assert.equal(run(r, t0 + M, t0 + 4 * M).turn, 2, 'again after 3 minutes'); assert.equal(run(r, t0 + 4 * M, t0 + 10 * M).turn, 4); assert.equal(run(r, t0 + 10 * M, t0 + 19 * M).turn, 4, 'then more rarely'); assert.equal(run(r, t0 + 19 * M, t0 + 20 * M).turn, 5);
  assert.equal(run(r, t0 + 20 * M, t0 + 30 * M, { band: ['Senn Mic'] }).turn, 5, 'a sermon does not repeat it'); assert.equal(run(r, t0 + 30 * M, t0 + 36 * M, { band: [] }), null, 'over after a long calm');
  assert.equal(run(new RecordReminder(null), t0, t0 + 5 * M, { looked: t0 + 30000 }), null, 'the files must have been looked at after the minute'); assert.equal(run(new RecordReminder(null), t0, t0 + 5 * M, { writing: null }), null, 'not known is not "no"'); assert.equal(run(new RecordReminder(null), t0, t0 + 9 * M, { band: ['Senn Mic', 'Keys'] }), null, 'a preacher and a piano are not a band');
  r = new RecordReminder(file); assert.ok(run(r, t0, t0 + 2 * M)); assert.equal(r.update({ band, writing: 24 }, t0 + 2 * M), null, 'the recording has begun');
  assert.ok(run(r, t0 + 3 * M, t0 + 5 * M)); r.later(30 * M, t0 + 5 * M); assert.equal(run(r, t0 + 5 * M, t0 + 34 * M), null); assert.ok(run(r, t0 + 35 * M, t0 + 37 * M), 'comes back by itself');
  r.skip(true, t0); assert.equal(run(r, t0, t0 + 60 * M), null); r = new RecordReminder(file); assert.ok(r.skipped(t0), 'remembered after a restart'); assert.ok(!r.skipped(t0 + 864e5), 'only for today');
  r.update({ band, writing: 24 }, t0 + M); assert.ok(!r.skipped(t0 + M), 'somebody records after all'); assert.ok(run(r, t0 + 2 * M, t0 + 4 * M));
});
test('reminder: only who is heard in the Main counts, one microphone counts once, and the alert never becomes "normal" for good', async () => {
  const { bandOf } = await import('./lib/remind.mjs'); const G = (n, mute) => ({ n, name: `G${n}`, group: true, toMain: true, mute }), ch = (n, x = {}) => ({ n, aux: [1], subs: [], ...x }), c32 = { channels: [ch(1), ch(2), ch(3, { aux: [2] }), ch(4, { aux: [], toMain: true }), ch(5), ch(6)], aux: [G(1, false), G(2, true)], sub: [] };
  const x = (n, stageCh, name, o) => ({ n, stageCh, name, fader: 50, mute: false, ...o }), on = { playing: true, strong: true }, L24 = { full: true, ch: [on, on, on, on, { playing: true, strong: false }, on] };
  assert.deepEqual(bandOf({ c32, L24, trace: [x(1, 1, 'DRMS H'), x(2, 1, 'DRMS M'), x(3, 2, 'Muted'), x(4, 3, 'Keys'), x(5, 4, 'keys '), x(6, 5, 'Leak'), x(1, 6, 'Off', { mute: true })] }).length, 2); assert.deepEqual(bandOf({ c32, L24: null, trace: [] }), []);
  const S = assess({ mac: { procs: { superrack: 1 } }, unrecorded: { since: 1, studio: false, names: ['Ema'], turn: 1 } }), a = S.alerts.find((y) => y.id === 'not-recording'); assert.equal(a.level, 'warn'); assert.match(a.evidence, /Studio One is not running/); assert.ok(!assess({ mac: {} }).alerts.some((y) => y.id === 'not-recording'));
  const src = fs.readFileSync(path.join(HERE, 'server.mjs'), 'utf8'); assert.match(src, /if \(a\.id === 'not-recording'\) \{[^}]*\}? ?[^}]*return json\(200, \{ ok: true \}\); \} memory\.judge/);
});
test('in-ear mixes: only the IEM mixes, with what goes into each; an empty copy on the other console is left out', async () => {
  const { earsOf } = await import('./lib/ears.mjs'); const r24 = { aux: [{ n: 1, name: 'Jordi IEM', fader: 75 }, { n: 2, name: 'Live', fader: 70 }, { n: 3, name: 'VOX IEM', group: true }], channels: [{ n: 1, name: 'Kick', sends: { 1: 0.4, 2: 0.9 } }, { n: 2, name: '', mute: true, sends: { 1: 0.7 } }] }, c32 = { aux: [{ n: 13, name: 'Jordi IEM', fader: 70 }, { n: 14, name: 'New IEM', fader: 0 }], channels: [{ n: 1, sends: {} }] };
  const L = earsOf({ r24, c32 }); assert.deepEqual(L.map((e) => e.id), ['r24-1', 'c32-14']); assert.deepEqual(L[0].rows, [{ n: 1, name: 'Kick', v: 0.4 }, { n: 2, name: 'Channel 2', v: 0.7, mute: true }]); assert.equal(L[0].who, 'Jordi'); assert.deepEqual(earsOf({}), []);
  const page = fs.readFileSync(new URL('./app/ears.html', import.meta.url), 'utf8'); assert.doesNotMatch(page, /post\(|method:/, 'the page can only read');
});
import net from 'node:net'; import { DawLink, Reader, packet, letters, guard as dawGuard, flat as dawFlat, summary as dawSummary, checks as dawChecks, roomOf } from './lib/daw.mjs';
const L4 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, vals = (o) => ({ values: o });
const dawTree = (o = {}) => ({ id: 'Synchronize', children: { transport: vals({ stop: 1, record: 0, start: 0, loop: 0, ...o }), document: vals({ title: 'Trial' }), recorddiskspace: vals({ remainingTime: '3:13 days', alertState: 0 }), mixer: { children: { input: { children: { ch1: vals({ label: 'A', input: '4' }), ch2: vals({ label: 'B', input: 'None' }), ch3: vals({ label: 'Keys', input: '35 + 36' }) } }, channel: { children: { ch1: vals({ type: 'AudioTrack', label: 'Ема', input: 'A', recordArmed: 1 }), ch2: vals({ type: 'AudioTrack', label: 'Click', input: 'B', recordArmed: 1 }), ch3: vals({ type: 'AudioTrack', label: 'Copy', input: 'A', recordArmed: 1 }), ch4: vals({ type: 'AudioTrack', label: 'Piano', input: 'Keys', recordArmed: 0 }), ch5: vals({ type: 'BusChannel', label: 'Bus' }) } } } } } });
const inPieces = (doc) => { const z = zlib.deflateSync(JSON.stringify(doc)), all = Buffer.concat([L4(z.length), z]), out = []; for (let o = 0; o < all.length; o += 200) { const p = all.subarray(o, o + 200); out.push(packet('CK', Buffer.concat([Buffer.from([0, 0]), Buffer.from('ZM'), L4(o), L4(all.length), L4(p.length), p]), 0x68)); } return Buffer.concat(out); };
const pv = (p, v) => { const f = Buffer.alloc(4); f.writeFloatLE(v); return packet('PV', Buffer.concat([Buffer.from(`${p}\0\0\0`, 'latin1'), f]), 0x68); }, tc = (tag, m, s) => { const b = Buffer.alloc(21); b.writeUInt16LE(m, 5); b.writeUInt16LE(s, 7); return packet('TC', Buffer.concat([Buffer.from(tag), b]), 0x68); };
const sayJM = (o) => { const b = Buffer.from(JSON.stringify(o)); return packet('JM', Buffer.concat([L4(b.length), b]), 0x68); };
async function pretendStudio(run) { const got = [], socks = []; const srv = net.createServer((c) => { socks.push(c); c.on('error', () => {}); c.on('data', (d) => got.push(d)); srv.hello?.(c); }); await new Promise((r) => srv.listen(0, '127.0.0.1', r)); try { return await run(srv, srv.address().port, got, socks); } finally { for (const c of socks) c.destroy(); srv.close(); } }
const until = async (f, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return true; await new Promise((r) => setTimeout(r, 15)); } return false; };
test('Studio One live: the guard lets out one subscription and the keep-alive, nothing else', async () => {
  const ID = 0x6e, ok = letters(ID); await pretendStudio(async (srv, port, got) => {
    const go = (f) => new Promise((res) => { const stopped = []; const s = dawGuard(net.connect(port, '127.0.0.1'), ok, (c) => stopped.push(c)); s.on('error', () => {}); s.on('close', () => setTimeout(() => res(stopped), 30)); s.on('connect', () => f(s)); });
    for (const p of [packet('PV', Buffer.from('transport/record\0\0\0\0\0\x80\x3f', 'latin1'), ID), packet('PS', Buffer.from('x\0\0\0y\0'), ID), packet('JM', Buffer.from('....{"id":"InvokeCommand"}'), ID), packet('JM', Buffer.from('....{"id":"QueryUserLicense"}'), ID), packet('FR', Buffer.alloc(0), ID), packet('UM', Buffer.alloc(2), ID), Buffer.concat([ok.keep, packet('PV', Buffer.alloc(0), ID)]), letters(0x65).subscribe]) { got.length = 0; const b = await go((s) => s.write(p)); assert.equal(b.length, 1); assert.equal(got.length, 0); }
    got.length = 0; assert.equal((await go((s) => { s.write(ok.subscribe); s.write(ok.subscribe); })).length, 1);
  }); const src = fs.readFileSync(path.join(HERE, 'lib/daw.mjs'), 'utf8'); assert.equal(src.match(/\.write\(/g).length, 2, 'only the two known packets are ever written'); assert.doesNotMatch(src.replace(/^\/\/.*$/gm, ''), /QueryUserLicense|InvokeCommand/);
});
test('Studio One live: reads the state in pieces, hears a recording at once, drops a licence answer, and says when it is gone', async () => {
  await pretendStudio(async (srv, port, got, socks) => {
    srv.hello = (c) => { const w = Buffer.concat([sayJM({ id: 'UserLicenseReply', productKey: 'X' }), tc('LpSt', 9, 33), tc('LpEn', 20, 28), inPieces(dawTree({ loop: 1 }))]); for (let i = 0; i < w.length; i += 77) c.write(w.subarray(i, i + 77)); };
    const link = new DawLink({ listen: false, gap: 0 }), said = []; let gone = 0; link.on('state', (s) => said.push(s)); link.on('offline', () => gone++); link.seen(port, 0x6e); assert.ok(await until(() => said.length)); const s = said[0];
    assert.ok(!JSON.stringify(link.F).includes('productKey')); assert.deepEqual([s.song, s.recording, s.tracks, s.armed, s.room], ['Trial', false, 4, 3, '3 days and 13 h']); assert.deepEqual(s.loop, { from: 573, to: 1228 }); assert.deepEqual(s.silent, ['Click']); assert.deepEqual(s.idle, ['Piano']); assert.deepEqual(s.twice, [{ bus: 'AVB 4', names: ['Ема', 'Copy'] }]);
    said.length = 0; socks.at(-1).write(pv('transport/record', 1)); assert.ok(await until(() => said.length)); assert.equal(said[0].recording, true); said.length = 0; socks.at(-1).write(Buffer.concat([pv('mixer/channel/ch1/volume', 0.3), pv('mixer/channel/ch2/recordArmed', 0)])); assert.ok(await until(() => said.length)); assert.equal(said[0].armed, 2); assert.equal(said.length, 1);
    const before = socks.length; assert.equal(link.refresh(), false, 'not more often than every five minutes'); assert.equal(link.refresh(0), true); assert.ok(await until(() => socks.length > before && said.at(-1)?.recording === false)); assert.equal(gone, 0, 'reading again is not a loss');
    socks.at(-1).destroy(); assert.ok(await until(() => gone === 1)); assert.equal(link.online, false); link.stop(); assert.equal(link.blocked, 0);
  });
});
test('Studio One live: what is said before the red button', () => {
  const sum = (o) => dawSummary(dawFlat(dawTree(o)), { LpSt: 573, LpEn: 1228 }), titles = (d) => dawChecks(d).map((c) => `${c.level}:${c.title}`); assert.deepEqual(titles(sum({ loop: 1 })), ['warn:Loop is on', 'warn:A ready track without an input', 'info:Will not be recorded', 'info:One input in two tracks']); assert.match(dawChecks(sum({ loop: 1 }))[0].detail, /^From 9:33 to 20:28\./);
  assert.ok(!titles(sum()).some((t) => /loop/.test(t))); assert.deepEqual(dawChecks(null), []); assert.equal(titles({ ...sum(), armed: 0, silent: [], idle: [], twice: [] })[0], 'warn:No track is ready to record'); assert.deepEqual([roomOf('5:07 hours'), roomOf('1:00 days'), roomOf('?'), roomOf()], ['5 h and 7 min', '1 day', '?', null]);
  const S = (d) => assess({ mac: {}, daw: d }).alerts.map((a) => a.id); assert.ok(S(sum({ loop: 1, record: 1 })).includes('rec-loop')); assert.ok(!S(sum({ loop: 1 })).includes('rec-loop'), 'before the recording it is only a line in the check'); assert.ok(!S(sum({ record: 1 })).includes('rec-loop'));
  const P = (d) => preflight(assess(lastFrame()), { mac: { procs: { studioOne: 5 } }, daw: d }).items.filter((i) => /[Rr]ecord|Loop/.test(i.title)); assert.deepEqual(P(sum({ loop: 1 })).map((i) => i.state).slice(-3), ['ok', 'look', 'look']); assert.match(P(sum({ loop: 1 })).at(-1).detail, /^on from 9:33 to 20:28, switch/); assert.equal(P(sum()).at(-1).state, 'ok'); assert.match(P(null).at(-1).detail, /running, but not recording/);
});
import { RecordingState } from './lib/daw.mjs';
test('Studio One live: start and stop are told once, the disk fills in when it is not heard, and a crash in the middle is a warning', () => {
  const S = { recording: false, armed: 29 }, R = { ...S, recording: true }, M = 60000, t = 1.8e12, r = new RecordingState(), on = { writing: 0, looked: t, running: true };
  r.hear(S); assert.equal(r.update(on, t), null); r.hear(R); assert.deepEqual(r.update(on, t), { start: true }); assert.equal(r.update(on, t + 1000), null); assert.equal(r.now(null, t).files, 29); assert.equal(r.now(null, t).soon, true); assert.deepEqual(r.now({ files: 28 }, t), { files: 28 });
  r.update({ writing: 0, looked: t + 2 * M, running: true }, t + 2 * M); assert.equal(r.again, 'differ', 'it says "recording", but no file grows: read again'); r.update({ writing: 28, looked: t + 2 * M, running: true }, t + 2 * M); assert.equal(r.again, null);
  r.hear(S); assert.deepEqual(r.update({ writing: 28, looked: t, running: true }, t + 9 * M), { stop: true, min: 9 }); assert.equal(r.now({ files: 28 }, t + 9 * M), null, 'files that still look fresh are not a recording'); r.update({ writing: 28, running: true }, t + 10 * M); assert.equal(r.again, 'old'); r.update({ writing: 28, running: true }, t + 12 * M); assert.equal(r.again, 'differ'); assert.equal(r.dropped, null);
  r.hear(R); r.update(on, t + 20 * M); r.lose(t + 30 * M); assert.equal(r.update({ writing: 28, running: true }, t + 30 * M), null, 'only not heard: the recording goes on'); assert.equal(r.now(null, t + 30 * M).files, 29); assert.deepEqual(r.update({ writing: 28, running: false }, t + 30 * M + 20000), { stop: true, min: 10 }); assert.ok(r.dropped);
  const A = assess({ mac: {}, dropped: r.dropped }).alerts.find((a) => a.id === 'rec-dropped'); assert.equal(A.level, 'warn'); assert.equal(r.update({ writing: 28, running: false }, t + 31 * M), null, 'told once'); r.hear(S); assert.equal(r.dropped, null, 'open again');
  const f = new RecordingState(); assert.equal(f.update({ writing: null }, t), null); assert.deepEqual(f.update({ writing: 3, running: true }, t), { start: true }); assert.deepEqual(f.update({ writing: 0, running: true }, t + 6 * M), { stop: true, min: 6 }); assert.equal(f.dropped, null); r.hear(S); r.update(on, t); r.lose(t + M); assert.equal(r.update({ writing: 28, running: false }, t + M), null, 'closed after the end is not a crash');
});
