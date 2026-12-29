// daw.mjs: what Studio One itself says is going on: does it record, which tracks are armed, is the loop on. READ-ONLY, over its own remote service (UCNet, TCP).
// The guard compares every outgoing packet byte for byte: one "Subscribe" and the keep-alive get out, nothing else. No record, no command, no parameter.
// "QueryUserLicense" is never sent: Studio One would answer with the licence key in clear text (finding N41). If such an answer comes, it is dropped unread.
// Port and server number change with every start of Studio One; both are in the announcement that it broadcasts itself (UDP 47809). Tried with 5.5.2, 2026-12-26.
import net from 'node:net'; import dgram from 'node:dgram'; import os from 'node:os'; import zlib from 'node:zlib'; import { EventEmitter } from 'node:events';

const HEAD = Buffer.from([0x55, 0x43, 0, 1]);
const le32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
export const packet = (code, data, to) => { const len = Buffer.alloc(2); len.writeUInt16LE(6 + data.length); return Buffer.concat([HEAD, len, Buffer.from(code), Buffer.from([0x68, 0, to, 0]), data]); };
export function letters(to) { // the only two packets that may leave
  const b = Buffer.from(JSON.stringify({ id: 'Subscribe', clientName: 'Svetlina Audio (read only)', clientInternalName: 'dawremote', clientType: 'Mac', clientDescription: 'read only', clientIdentifier: '7b1f0c52a94e6d33', clientOptions: '', clientEncoding: 23117 }));
  return { subscribe: packet('JM', Buffer.concat([le32(b.length), b]), to), keep: packet('KA', Buffer.alloc(0), to) };
}
export function guard(sock, ok, onBlocked = () => {}) {
  const real = sock.write.bind(sock); let subs = 0;
  sock.write = (b, ...r) => { const x = Buffer.from(b); if (x.equals(ok.keep) || (x.equals(ok.subscribe) && subs++ === 0)) return real(x, ...r); onBlocked(x.toString('latin1', 6, 8)); sock.destroy(); return false; };
  return sock;
}

const parse = (b) => { try { return JSON.parse(b.toString('utf8')); } catch { return null; } };
// Bytes in, messages out: { id, ... } for a document, { path, value } for one changed value, { tag, sec } for a place in time.
export class Reader {
  constructor(on) { this.b = Buffer.alloc(0); this.on = on; this.parts = []; }
  push(d) {
    this.b = Buffer.concat([this.b, d]);
    for (;;) { const s = this.b.indexOf(HEAD); if (s < 0) { if (this.b.length > 1e6) this.b = Buffer.alloc(0); return; } if (s) this.b = this.b.subarray(s);
      if (this.b.length < 6) return; const n = this.b.readUInt16LE(4); if (this.b.length < 6 + n) return;
      const p = Buffer.from(this.b.subarray(6, 6 + n)); this.b = this.b.subarray(6 + n); if (n >= 6) { let m = null; try { m = this.#one(p.toString('latin1', 0, 2), p.subarray(6)); } catch {} if (m && !/License/.test(m.id || '')) this.on(m); } }
  }
  #one(code, d) {
    if (code === 'CK') { const off = d.readUInt32LE(4), total = d.readUInt32LE(8), size = d.readUInt32LE(12); if (total > 64e6) return null; if (off === 0) this.parts = []; this.parts.push(d.subarray(16)); if (off + size < total) return null; const all = Buffer.concat(this.parts); this.parts = []; return parse(zlib.inflateSync(all.subarray(4), { maxOutputLength: 64e6 })); }
    if (code === 'ZM') return parse(zlib.inflateSync(d.subarray(4), { maxOutputLength: 64e6 })); if (code === 'JM') return parse(d.subarray(4));
    if (code === 'PV' || code === 'PS') { const z = d.indexOf(0); if (z < 1 || d.length < z + 4) return null; const path = d.toString('latin1', 0, z); return { path, value: code === 'PV' ? d.readFloatLE(d.length - 4) : d.toString('utf8', z + 3).replace(/\0.*$/s, '') }; }
    if (code === 'TC' && d.length === 25) { const [h, m, s, ms] = [7, 9, 11, 13].map((i) => d.readUInt16LE(i)); return m < 60 && s < 60 && ms < 1000 ? { tag: d.toString('latin1', 0, 4), sec: h * 3600 + m * 60 + s + ms / 1000 } : null; }
    return null;
  }
}
// Only what is asked for here is kept. Everything else that Studio One tells goes by.
const WANTED = /^(transport\/(record|stop|start|loop)|document\/title|recorddiskspace\/\w+|mixer\/(input|channel)\/ch\d+\/(type|label|input|recordArmed))$/;
export function flat(n, p = '', r = {}) { for (const [k, v] of Object.entries(n?.values || {})) { const q = p ? `${p}/${k}` : k; if (WANTED.test(q)) r[q] = v; } for (const [k, v] of Object.entries(n?.children || {})) flat(v, p ? `${p}/${k}` : k, r); return r; }

// The device "StudioOne Inputs": 1-24 = AVB, 25-88 = USB 1-64 of the 32 (lib/studio.mjs).
const busOf = (s) => { const n = String(s).split('+').map((x) => parseInt(x, 10)).filter(Boolean); return !n.length ? '' : n[0] <= 24 ? `AVB ${n.join('/')}` : n[0] <= 88 ? `USB ${n.map((x) => x - 24).join('/')}` : 'input of the Mac'; };
// "3:13 days" → "3 days and 13 h". Anything else that Studio One may write is shown as it is.
export const roomOf = (s) => { const m = /^(\d+):(\d+)\s*(day|hour|min)/i.exec(s || ''); if (!m) return s || null; const [a, b] = [+m[1], +m[2]], w = { day: [a === 1 ? 'day' : 'days', 'h'], hour: ['h', 'min'], min: ['min', 'sec'] }[m[3].toLowerCase()]; return `${a} ${w[0]}${b ? ` and ${b} ${w[1]}` : ''}`; };
export function summary(F, loop = null) {
  const list = (g) => Object.keys(F).map((k) => k.match(new RegExp(`^mixer/${g}/ch(\\d+)/label$`))?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b).map((n) => ({ n, name: String(F[`mixer/${g}/ch${n}/label`] || '').trim(), type: F[`mixer/${g}/ch${n}/type`], input: F[`mixer/${g}/ch${n}/input`], armed: F[`mixer/${g}/ch${n}/recordArmed`] >= 0.5 }));
  const socket = new Map(list('input').map((x) => [x.name, x.input])), T = list('channel').filter((t) => !t.type || t.type === 'AudioTrack').map((t) => ({ ...t, bus: busOf(socket.get(String(t.input ?? '').trim())) }));
  const armed = T.filter((t) => t.armed), used = new Map(); for (const t of armed) if (t.bus) used.set(t.bus, [...(used.get(t.bus) || []), t.name || `№ ${t.n}`]);
  const on = (k) => F[`transport/${k}`] >= 0.5, name = (t) => t.name || `№ ${t.n}`;
  return { song: F['document/title'] || null, recording: on('record'), playing: on('start') && !on('record'), loop: on('loop') && { from: loop?.LpSt ?? null, to: loop?.LpEn ?? null }, tracks: T.length, armed: armed.length, silent: armed.filter((t) => !t.bus).map(name), idle: T.filter((t) => !t.armed && t.bus).map(name),
    twice: [...used].filter(([, v]) => v.length > 1).map(([bus, names]) => ({ bus, names })), room: roomOf(F['recorddiskspace/remainingTime']), diskAlert: F['recorddiskspace/alertState'] > 0 };
}
const clockOf = (s) => { const t = Math.floor(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(t % 60).padStart(2, '0')}`; };
export const loopSpan = (l) => (l && l.from !== null && l.to !== null ? `from ${clockOf(l.from)} to ${clockOf(l.to)}` : '');
// What to look at before the red button: [level, title, words]. Empty = nothing.
export function checks(d) {
  if (!d) return []; const out = [], add = (level, title, detail) => out.push({ level, title, detail }), span = loopSpan(d.loop);
  if (d.loop) add('warn', 'Loop is on', `${span ? `${span[0].toUpperCase()}${span.slice(1)}. ` : ''}${d.recording ? 'When it reaches the end of the loop, Studio One goes back and the recording may be cut in pieces.' : 'Switch it off before you start the recording, or it may be cut in pieces.'}`);
  if (!d.armed) add('warn', 'No track is ready to record', 'The red button of the tracks is not lit. Nothing will be recorded.');
  if (d.silent.length) add('warn', d.silent.length === 1 ? 'A ready track without an input' : 'Ready tracks without an input', `${d.silent.join(', ')}. ${d.silent.length === 1 ? 'It will record' : 'They will record'} silence.`);
  if (d.diskAlert) add('warn', 'Studio One warns about the disk', d.room ? `${d.room} left.` : 'Look at the space for recording.');
  if (d.idle.length) add('info', d.idle.length === 1 ? 'Will not be recorded' : 'Will not be recorded:', `${d.idle.join(', ')}. ${d.idle.length === 1 ? 'It has an input but is not ready' : 'They have an input but are not ready'} to record.`);
  if (d.twice.length) add('info', 'One input in two tracks', `${d.twice.map((x) => `${x.names.join(' and ')} (${x.bus})`).join('; ')}.`);
  return out;
}

const mine = (ip) => ip === '127.0.0.1' || Object.values(os.networkInterfaces()).flat().some((a) => a?.address === ip);
// Stays connected and listens, so that the start of a recording is known at once. Studio One on another computer is never contacted.
export class DawLink extends EventEmitter {
  constructor({ host = '127.0.0.1', listen = true, wait = 8000, gap = 10000, fresh = 300000 } = {}) { super(); Object.assign(this, { host, listen, wait, gap, fresh, F: null, loop: {}, at: 0, online: false, stopped: false, next: 0, blocked: 0 }); }
  start() {
    if (this.listen) { const u = this.udp = dgram.createSocket({ type: 'udp4', reuseAddr: true }); u.on('error', () => { try { u.close(); } catch {} this.udp = null; });
      u.on('message', (m, from) => { if (m.length > 32 && m.toString('latin1', 6, 8) === 'DA' && m.includes('Studio One/') && mine(from.address)) this.seen(m.readUInt16LE(4), m[8]); }); u.bind(47809); }
    return this;
  }
  seen(port, id) { if (this.stopped || !port || (this.sock && this.port === port && this.id === id) || Date.now() < this.next) return; this.port = port; this.id = id; this.#open(); }
  #open() {
    this.#drop(); this.next = Date.now() + this.gap; const ok = letters(this.id), s = this.sock = guard(net.connect(this.port, this.host), ok, (code) => { this.blocked++; this.emit('blocked', code); });
    this.slow = setTimeout(() => { if (s === this.sock) this.#lost(); }, this.wait);
    const r = new Reader((m) => { if (s === this.sock) this.#take(m); });
    s.on('connect', () => { s.write(ok.subscribe); this.ka = setInterval(() => s.write(ok.keep), 1000); }); s.on('data', (d) => r.push(d)); s.on('error', () => {}); s.on('close', () => { if (s === this.sock) this.#lost(); });
  }
  #take(m) {
    if (m.id === 'Synchronize') { const F = flat(m); if (!('transport/record' in F)) return this.online && this.#part(); clearTimeout(this.slow); this.F = F; this.at = Date.now(); this.online = true; return this.#tell(300); } // the loop is told in packets of its own, around this one
    if (m.id === 'SubscriptionLost') return this.#lost(); if (m.tag) { if (m.tag !== 'LpSt' && m.tag !== 'LpEn') return; this.loop[m.tag] = m.sec; return this.online && this.#tell(300); }
    if (m.path) { if (!this.F || !WANTED.test(m.path) || this.F[m.path] === m.value) return; this.F[m.path] = m.value; return this.#tell(m.path.startsWith('transport/') ? 50 : 500); }
    if (/^Synchronize/.test(m.id || '') && this.online) this.#part();
  }
  #part() { this.parts ??= setTimeout(() => { this.parts = null; this.refresh(0); }, 5000); } // a part of the tree is new (a track was added, another song): when it settles, read it whole
  #tell(ms) { if (this.telling && ms >= this.soon) return; clearTimeout(this.telling); this.soon = ms; this.telling = setTimeout(() => { this.telling = null; if (this.online) this.emit('state', summary(this.F, this.loop)); }, ms); }
  // Read everything again. Used when the files on the disk say something else than Studio One.
  refresh(gap = this.fresh) { if (this.stopped || !this.port || Date.now() - this.at < gap) return false; this.at = Date.now(); this.#open(); return true; }
  #drop() { clearInterval(this.ka); clearTimeout(this.slow); const s = this.sock; this.sock = null; if (s) { try { s.end(); } catch {} setTimeout(() => s.destroy(), 500).unref(); } }
  #lost() { this.#drop(); clearTimeout(this.parts); this.parts = null; clearTimeout(this.telling); this.telling = null; const was = this.online; this.online = false; this.F = null; this.loop = {}; if (was) this.emit('offline'); }
  stop() { this.stopped = true; clearTimeout(this.parts); clearTimeout(this.telling); this.#drop(); this.online = false; try { this.udp?.close(); } catch {} this.udp = null; }
}

// Is it recording? Studio One says it at once. When it is not heard, the files on the disk say it, up to a minute later and for two minutes after the end.
// said = its last summary, null when it is not heard; gone = when it was heard last; dropped = it went away (closed or crashed) in the middle of a recording.
const FRESH = 150000;
export class RecordingState {
  constructor() { this.clear(); }
  clear() { this.since = 0; this.end = 0; this.said = this.last = null; this.gone = 0; this.dropped = null; this.again = null; }
  hear(s) { this.said = this.last = s; this.gone = 0; this.dropped = null; }
  lose(t = Date.now()) { this.said = null; this.gone = t; }
  #on({ writing, looked, running }, t) {
    const files = writing > 0, s = this.said; this.again = null; if (!s) return this.gone && t - this.gone < FRESH ? !!this.since && running !== false : files;
    if (s.recording ? this.since && !files && looked - this.since > 90000 : files && t - this.end > FRESH) this.again = 'differ'; else if (!s.recording) this.again = 'old'; // differ = the disk says something else: ask Studio One again
    return s.recording;
  }
  // writing = how many files grow (null = not known yet), looked = when that was seen, running = is the program running (null = not known). Returns { start } or { stop, min } when something turned.
  update({ writing = null, looked = 0, running = null } = {}, t = Date.now()) {
    if (this.dropped && t - this.dropped.at > 1800000) this.dropped = null; const on = this.#on({ writing, looked, running }, t);
    if (on && !this.since) { this.since = t; this.dropped = null; return { start: true }; }
    if (!on && this.since && (this.said || running === false || writing === 0)) { const ms = t - this.since; if (!this.said && running === false) this.dropped = { at: t, since: this.since }; this.since = 0; this.end = t; return { stop: true, min: Math.round(ms / 60000) }; }
    return null;
  }
  // For the screens: files = what is known from the disk and the levels (lib/record.mjs).
  now(files, t = Date.now()) { const s = this.said, soon = () => ({ since: this.since || t, files: this.last?.armed || 0, tracks: this.last?.armed || 0, known: 0, playing: 0, quiet: [], apart: [], gone: [], soon: true }); if (s) return s.recording ? files || soon() : null; return this.gone && t - this.gone < FRESH ? (this.since ? files || soon() : null) : files; }
}
