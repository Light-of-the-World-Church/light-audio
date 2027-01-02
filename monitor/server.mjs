#!/usr/bin/env node
/*
 * Light Audio (in the code: the monitor): read-only monitor of the church sound system, with its own web interface.
 *
 *   node server.mjs --demo      an invented church, everything moves, no device is needed and nothing real is touched
 *   node server.mjs --live      watch the real system (reads only)
 *   node server.mjs --replay    replay the recorded incident of 2026-12-22, touches nothing real
 *
 * Options: --port 8787  --data <folder>  --minutes N (stop by itself after N minutes)
 *          --meters     also read signal levels. OFF by default
 *          --venu <ip>  once a minute ask by ping whether the crossover is on. OFF by default
 *
 * It cannot change the consoles: lib/ucnet.mjs lets out only subscribe, keep-alive and list requests.
 *          --lan        also answer devices on the church network, each let in with a one-time code (lib/access.mjs)
 *
 * Without --lan it listens on 127.0.0.1 only. Looking is all a device can do: there is no control in this program.
 */
import { attempt, diskBad } from './lib/disk.mjs';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { flatten, dropPrivate, consoleModel, kindOf, moved } from './lib/state.mjs';
import { assess, headline, traceChannels, mainLink, AVB_STREAMS_EXPECTED } from './lib/sound.mjs';
import { patchOf, loopsIn } from './lib/patch.mjs'; import { planOf } from './lib/plan.mjs'; import { RecordWatch, tracksOf } from './lib/record.mjs'; import { earsOf } from './lib/ears.mjs';
import { recordings } from './lib/studio.mjs'; import { checks as dawChecks, RecordingState } from './lib/daw.mjs'; import { disk } from './lib/mac.mjs';
import { ClickTempo, TapLog, tapMs, nearest } from './lib/tempo.mjs';
import { createHash } from 'node:crypto';
import { diaryLines } from './lib/diary.mjs';
import { LevelTracker, flowOf, LossWatch, MutedWatch, StereoWatch, stereoPairs } from './lib/levels.mjs';
import { BlackBox } from './lib/blackbox.mjs';
import { Memory, factsOf, settle } from './lib/memory.mjs'; import { Startup, ClockProof, stepsFor } from './lib/startup.mjs';
import { WiringLog, wiringOf, diffWiring, applyDraft, allWires, differAll } from './lib/wiring.mjs';
import { whatIf, allToNetwork } from './lib/whatif.mjs';
import { cardOf, withStops, brokenOf } from './lib/card.mjs';
import { dayOf, days, linesOf } from './lib/day.mjs';
import { loadSections, search } from './lib/search.mjs';
import { Guide, helpFile, helpPage, HELP } from './lib/guide.mjs';
import { Known } from './lib/known.mjs'; import { Addresses, silence } from './lib/find.mjs'; import { TroubleWatch, gather, page, short, bad } from './lib/incident.mjs'; import { plugChanges, plugLines } from './lib/superrack.mjs'; import { SuperRackLog } from './lib/srlog.mjs'; import { gapOf } from './lib/gap.mjs'; import { TalkWatch, servicesOf } from './lib/talk.mjs';
import { Rest, long } from './lib/rest.mjs';
import { RecordReminder, bandOf } from './lib/remind.mjs';
import { Baselines, compare } from './lib/baseline.mjs';
import { preflight, PEOPLE } from './lib/preflight.mjs';
import { openTopology, loadCards, study, mapOf, namesOf, general, OURS } from './lib/topology.mjs'; import { Readers, findReaders, clean } from './lib/readers.mjs'; import { viewOf, tryOut } from './lib/roads.mjs'; import { tellsOf } from './lib/tells.mjs';
import { site, VENDOR } from './lib/site.mjs';
import { Versions, trial, guarded } from './lib/version.mjs';
import { ROLES, Access, lanAddresses, sameNet, isLoopback } from './lib/access.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const has = (n) => argv.includes('--' + n);
const DEMO = has('demo'), KB = path.resolve(HERE, DEMO ? 'replay' : '..'); // the folder above the program may hold our own rules, manuals, notes and snapshots
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const MODE = has('live') || DEMO ? 'live' : 'replay';
const PORT = Number(opt('port', 8787));
const DATA = DEMO && !opt('data') ? fs.mkdtempSync(path.join(os.tmpdir(), 'audio-demo-')) : opt('data', MODE === 'live' ? path.join(KB, 'monitor-data') : path.join(os.homedir(), '.local/share/audiosystem/monitor-replay'));

const versions = new Versions(HERE), GUARDED = guarded();
const memory = new Memory(DATA);
const baselines = new Baselines(path.join(DATA, 'good'));
const REAL = MODE === 'live' && !DEMO && !opt('data'); // only the real watching writes in the real places; a trial, a replay and the demo keep to their own folder
const LOCAL = path.join(os.homedir(), '.local/share/audiosystem');
const LAN = has('lan'); const access = new Access(opt('access', path.join(DEMO ? DATA : LOCAL, 'monitor-access.json')));
const CROSSOVER = opt('venu', null);
const RECORDINGS = site.recordings; // read-only: only file times are looked at
const wiring = new WiringLog(path.join(DATA, 'wiring'));
let sections = loadSections(KB); const guide = new Guide(KB); // the living guide: library/guide.md and the manuals
const addresses = new Addresses(path.join(REAL ? LOCAL : DATA, 'addresses.json')); let ear = null, talked = []; // where the consoles were found, whether the network is heard, and with which consoles other programs talk
const known = new Known(path.join(REAL ? LOCAL : DATA, 'last-seen.json'), DATA); // the last state is saved often, so on this Mac and not in Dropbox
const rest = new Rest(path.join(REAL ? LOCAL : DATA, 'watch-off.json')); // stopped with the button: the last picture stays
const reminder = new RecordReminder(path.join(REAL ? LOCAL : DATA, 'no-recording.json')); let unrecorded = null, macWatch = null; // plays, but is not recorded
const SERVICES = servicesOf(site.services), talking = new TalkWatch(SERVICES.list); if (SERVICES.bad) console.error(`site.json, services: ${SERVICES.bad} cannot be understood`); // the hours in which the talkback must not reach the hall
const now = { c32: null, r24: null, mac: {}, sr: null, song: null, daw: null }; // daw = what Studio One itself says (lib/daw.mjs)
const STARTED = Date.now(); let since = STARTED; // since = when the watching last began
const flats = { c32: null, r24: null }; // every parameter of each console, for deep reading
let result = null, clock = null, replay = null;
const METERS = MODE === 'live' && (has('meters') || DEMO);
const levels = { c32: new LevelTracker(32), r24: new LevelTracker(32) }; let flow = null;
const box = new BlackBox(path.join(REAL ? LOCAL : DATA, 'levels')); // a test with its own data folder never writes among the real levels
const tempo = { click: new ClickTempo(), taps: new TapLog(memory.loadTaps()), channel: null, delay: null, fx: null }; // display only, nothing goes to the console
const clients = new Set();
// Which devices there are and what connects them: topology.json beside site.json, or the example. PRESENT = which of the five places that the pages know are here; null = no own list, so all of them.
const topo = openTopology({ example: DEMO || MODE === 'replay' }), CARDS = loadCards(), PLAN = study(topo.T, CARDS), PRESENT = topo.own ? new Set(Object.keys(PLAN.fits.at)) : null, inPlace = (p) => !PRESENT || PRESENT.has(p), NAMES = topo.own ? namesOf(topo.T, PLAN.fits.at) : OURS;
if (topo.bad) PLAN.wrong.unshift(`topology.json cannot be read: ${topo.bad}`);
let readers = null, badReaders = [];
// Another building: its roads are drawn from its own list and from what is known of each device now (lib/roads.mjs). null = our five devices, which have pictures of their own.
const GEN = general(PLAN.fits, topo.own); let wires = { key: 'none', view: null, state: {}, from: '' };
function rewire() {
  if (!GEN) return; const d = devices(), ours = Object.fromEntries(Object.entries(tellsOf(PLAN.fits.at, known.all(now), (p) => d[p]?.s === 'old')).map(([id, s]) => [id, { ...clean({ ...s, online: true }), ...(s.old && { old: true }) }])), state = { ...ours, ...readers?.state };
  const from = JSON.stringify(state, (k, v) => (k === 'db' || k === 'at' || k === 'say' || k === 'level' ? undefined : v)); if (from === wires.from && wires.view) return; let view; try { view = viewOf(topo.T, CARDS, state, PLAN); } catch (e) { console.error('roads:', e.message); return; } wires = { key: createHash('sha1').update(from).digest('hex').slice(0, 10), view, state, from };
}
const startup = MODE === 'live' ? new Startup(path.join(DATA, 'startups.json'), SERVICES.list, stepsFor(PRESENT, NAMES)) : null, proof = new ClockProof(); let heard = 0, lastPlay = 0; // heard = when the Main of the 32 was last seen to come through to the 24R
const EYES = !topo.own ? PEOPLE : Array.isArray(topo.T.eyes) ? topo.T.eyes.filter((x) => typeof x === 'string').slice(0, 12) : PEOPLE.slice(1); // what a person checks by eye; the first one speaks of our crossover

// ---------- think ----------
let patch = { text: 'null', key: 'none' }; // the columns and cables; screens fetch them only when the key changes
let openAlerts = new Map(), carried = new Set();
const acks = new Map(); // “I saw it”: who has seen a problem that is still open, so that the others know. Forgotten when the problem ends.
// What a person called normal does not decide the headline on any screen.
const more = () => (rest.off ? [] : Object.entries(readers?.state || {}).map(([id, r]) => ({ id, level: r.level, detail: r.say }))); // the devices that a reader sees, for the first sentence
const sayFirst = (s, n) => { const left = s.alerts.filter((a) => a.verdict !== 'normal'), heavy = (L) => L.filter((a) => a.level === 'crit' || a.level === 'warn').length; Object.assign(s, headline(left, { resting: s.resting, mac: n.mac, c32: n.c32, r24: n.r24, chain: [...s.chain, ...more()], present: PRESENT }, heavy(s.alerts) - heavy(left))); };
const netNow = () => silence({ ear, others: talked.filter((h) => !Object.values(links).some((l) => l.online && l.at === h)), missing: ['c32', 'r24'].filter((id) => inPlace(id) && !now[id]), at: (id) => addresses.of(id) }); // why a console is not seen
function think() {
  const t = clock ? new Date(clock) : rest.off ? new Date(rest.off.at) : new Date(); if (rest.off) return thinkOff(t); lookAtChanges(t);
  const facts = [...factsOf(now.c32, 'SL32'), ...factsOf(now.r24, '24R')].filter((f) => !/:(ch\d+:(in|name)|avb\d+|project)$/.test(f.key)); // the connections are watched by lib/known.mjs, with a question
  let s = assess({ ...now, c32: proof.of(now.c32, heard), unusual: memory.unusual(facts, dayKey(t)), expectConsoles: !rest.off && (MODE === 'replay' || Date.now() - since > 30000), flow, loops: loopsIn(now), rec: recNow(), dropped: recState.dropped, unrecorded, changes: known.waiting(), unwritten: diskBad(), present: PRESENT, names: NAMES, net: netNow(), talk: talking.update(now.c32?.talk, +t) }); // the first 30 s are for connecting
  if (startup) { for (const line of startup.update(seenNow(), +t)) memory.note('Switching on', line, t); s = startup.soften(s, +t); }
  for (const a of s.alerts) { judged(a); if (acks.has(a.id)) a.seen = acks.get(a.id); if (a.ask) memory.ask(a.id, a.ask, { why: a.title }, t); }
  sayFirst(s, { ...now, c32: proof.of(now.c32, heard) }); Object.assign(s, startup?.headline(s)); s.trace = withStops(s.trace, now, brokenOf(s.chain)); const active = new Map(s.alerts.filter((a) => a.verdict !== 'normal').map((a) => [a.id, a]));
  const { fresh, gone, open } = settle(active, openAlerts, carried, ['c32', 'r24', 'sr'].every((p) => !inPlace(p) || now[p]) && !!(now.mac.procs || !inPlace('mac')) || startup?.phase === 'rest');
  for (const a of fresh) { memory.seen(a, t); if (!a.change) memory.note({ crit: 'Urgent', warn: 'Attention', info: 'Good to know' }[a.level], `${a.title}. ${a.evidence}`, t); }
  for (const a of gone) { acks.delete(a.id); if (a.id.startsWith('change-')) continue; const blind = !a.id.startsWith('offline') && ['c32', 'r24'].some((p) => inPlace(p) && !now[p]); memory.note(blind ? 'Not visible' : 'Over', a.id === 'talkback-hall' ? `${a.title}. ${a.evidence}` : a.opened || a.title, t); } // no data is not the same as solved
  for (const [id, a] of open) a.opened = openAlerts.get(id)?.opened || a.title; openAlerts = open; if (MODE === 'live') memory.keepOpen(open); watchTrouble(s.resting ? [] : s.alerts);
  if (now.c32 && now.r24 && now.sr) { const saved = wiring.record(wiringOf(now), t, { settle: MODE === 'live' ? 15000 : 0, seen: { c32: now.c32, r24: now.r24, sr: now.sr, ...(now.song && !now.song.error && !studio?.want && { song: now.song }) } }); if (saved?.first) memory.note('Connections', 'wrote down the first arrangement', t); }
  redraw(s); result = s; push();
}
// What has come so far, for lib/startup.mjs. null = not known yet.
function seenNow() {
  const m = now.mac, has = (n) => (m.devices ? m.devices.some((d) => d.name === n) : null); return { c32: !!now.c32, r24: !!now.r24, clock: now.r24 ? now.r24.clock === undefined || now.r24.clock === 1 : false, avb: m.streams ? !!now.r24 && m.streams.filter((x) => x.streaming).length >= AVB_STREAMS_EXPECTED && !(m.avbErrors?.lines > 0) : null,
    usb: has(NAMES.usb) && (!NAMES.sr || has(NAMES.sr)), sr: m.procs ? m.procs.superrack !== null : null, hall: heard, playing: METERS ? Date.now() - lastPlay < 5000 : null };
}
function redraw(s = result) {
  rewire();
  const seen = known.all(now), p = patchOf(seen); if (p) Object.assign(p, { dev: devices(), chg: marks(), plan: planOf({ ...seen, mac: now.mac, names: NAMES }), broken: brokenOf(s?.chain) }); shown = Object.values(p?.dev || {}).some((d) => d.s === 'old') ? withStops(traceChannels(seen.c32, seen.r24, seen.sr), seen, {}) : null; const text = JSON.stringify(p); if (text !== patch.text) patch = { text, key: p ? createHash('sha1').update(text).digest('hex').slice(0, 10) : 'none' };
}
// Stopped: the same judgement over the last picture. Nothing goes to the diary, nothing is learned, no new questions.
function thinkOff() {
  if (!lastSeen) return push(); const s = assess({ ...lastSeen.now, unusual: [], expectConsoles: false, flow: lastSeen.flow, changes: known.waiting(), unwritten: diskBad(), present: PRESENT, names: NAMES }); for (const a of s.alerts) judged(a); sayFirst(s, lastSeen.now); s.trace = withStops(s.trace, lastSeen.now, brokenOf(s.chain));
  redraw(s); result = s; push();
}
let lastSeen = null; // { now, flats, flow } while the watching is stopped
// The picture of the connections stays whole: what is off is shown as it was last seen, and said so.
let shown = null;
const alive = (id) => (id === 'c32' || id === 'r24' ? !!now[id] : !!now[id] && !now[id].error && (now.mac.procs ? now.mac.procs[id === 'sr' ? 'superrack' : 'studioOne'] != null : true));
function lookAtChanges(t) { for (const id of ['r24', 'c32', 'sr', 'song']) { const m = now[id]; if (!m || m.error) continue; if (alive(id) || !known.last[id]) known.see(id, m, t); if (id === 'song' && studio?.want) continue; // a song that somebody only looks at here is not a change
  for (const line of known.check(id, m, t, { settle: MODE === 'live' ? 15000 : 0 })) memory.note('Connections', line, t); } }
function devices() { const d = {}; for (const id of ['r24', 'c32', 'sr', 'song']) { const c = known.open(id), last = known.last[id]; if (!alive(id)) { if (last || now[id]) d[id] = { s: 'old', at: last?.at || null, ...(!rest.off && MODE === 'live' && Date.now() - since < 30000 && { soon: true }) }; } else if (c && c.usual !== null) d[id] = { s: 'new', place: c.place, usual: c.usual, n: c.list.length }; else if (c) d[id] = { s: 'changed', n: c.list.length }; } return d; }
function marks() { const m = {}; for (const c of known.waiting()) for (const x of c.list) if (x.row) (m[x.row] ??= []).push(`${x.what}: was ${x.from}, now ${x.to}`); return m; }
const dayKey = (t) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
let thinking = null; const thinkSoon = () => { thinking ??= setTimeout(() => { thinking = null; think(); }, 400); };

const urgent = (simple = true) => [...openAlerts.values()].filter((a) => a.level === 'crit' || a.level === 'warn').map((a) => ({ id: a.id, level: a.level, title: a.title, where: a.where, hall: a.hall, simple: a.simple, steps: simple && a.simple ? [a.simple] : (a.steps || []).slice(0, 2), ...(acks.has(a.id) && { seen: acks.get(a.id) }) }));
const brief = (p) => ({ mode: p.mode, places: p.places, watch: p.watch, people: EYES, recording: !!p.rec, playing: !!(METERS && !rest.off && levels.c32.read()?.mainPlaying), alerts: rest.off ? [] : urgent(), meters: p.meters, at: p.at, replay: p.replay, mics: p.mics, systems: p.systems.map(({ id, title, level, headline, chain }) => ({ id, title, level, headline, chain })) });
// Where an open microphone stops, for the page of the volunteer, which gets no levels: a broken road counts only while the 32 really hears nothing there.
const micsNow = () => { const L = METERS && !rest.off ? levels.c32.read() : null; return now.c32.channels.filter((c) => /S\d|senn/i.test(c.name)).map(({ n, name, fader, mute }) => { const a = L?.ch[n - 1], x = result?.trace.find((t) => t.n === n)?.stops?.find((s) => !(s.link && a && !a.silent)); return { n, name, fader, mute, ...(x && { stop: x.short }) }; }); };
function payload() {
  const brief = (m) => m && { model: m.model, firmware: m.firmware, project: m.project, scene: m.scene, params: m.params };
  return { mode: MODE, meters: METERS, people: EYES, at: clock || rest.off?.at || Date.now(), watch: { off: rest.off }, services: SERVICES.list, boot: rest.off ? null : startup?.view(Date.now()) || null, places: PRESENT && [...PRESENT], ...(GEN && { general: GEN, wiresKey: wires.key, there: there() }), box: METERS ? { since: box.since, error: box.error } : null, systems: result ? [{ ...result, ...(shown && { trace: shown }), ...(GEN === 'only' && { chain: Object.entries(there()).map(([id, d]) => ({ id: `t-${id}`, title: id, level: d.level, detail: d.say || (d.level === 'unknown' ? 'I do not see it' : '') })) }) }] : [], changes: known.waiting(), consoles: { c32: brief(now.c32), r24: brief(now.r24) },
    rec: recNow(), daw: dawNow(), remind: { due: unrecorded && { since: unrecorded.since, studio: unrecorded.studio }, skip: reminder.skipped() }, ears: now.r24 ? now.r24.aux.filter((a) => a.name).map(({ n, name, fader, mute }) => ({ n, name, fader, mute })) : [],
    mics: now.c32 ? micsNow() : [],
    patchKey: patch.key, guideKey: guide.key, diary: memory.recent.slice(0, 200), questions: memory.questions, issues: Object.values(memory.issues), learning: memory.progress(), wiring: wiring.list(), good: baselines.list(), replay: replay && { at: replay.i, frames: replay.frames.map((f) => ({ label: f.label, note: f.note })) } };
}
const NOTES = ['knowledge/emergency-no-sound.md', 'knowledge/presonus-series3-avb.md', 'system/mac-audio.md', 'system/devices.md', 'system/signal-map.md', 'findings.md']; // what a problem may point to, nothing else
const noted = new Set(NOTES.filter((f) => fs.existsSync(path.join(KB, f)))), judged = (a) => { a.verdict = memory.verdictFor(a); if (a.kb && !noted.has(a.kb)) delete a.kb; }; // a link only to a note that is there
const dayCache = new Map();
function wasOf(id) {
  const it = wiring.get(id); if (!it) return null; const cur = known.all(now), then = wiring.seen(id), list = it.full ? differAll(it.full, allWires(cur), cur) : diffWiring(it.map, wiringOf(cur)), p = then && patchOf(then), chg = {};
  for (const x of list) if (x.row) (chg[x.row] ??= []).push(`${x.what}: then ${x.from}, now ${x.to}`);
  return { id, at: it.at, good: it.good, whole: !!it.full, places: it.places || null, list, patch: p && { ...p, chg } };
}
// Each role gets only what it needs. The list of devices is for the person at this Mac.
const forRole = (role, p = payload()) => ({ v: versions.v, ...(role === 'view' || role === 'music' ? { ...brief(p), role, ...(role === 'music' && { tempo: METERS && !rest.off ? tempoShort() : null }) } : role === 'owner' ? { ...p, role, lan: LAN ? lanUrls() : null, devices: access.list(), update: versions.offer && { ...versions.offer, guarded: GUARDED } } : { ...p, role }) });
function push() { if (!clients.size) return; const p = payload(), ready = {}; for (const c of clients) c.write(ready[c.role] ??= `data: ${JSON.stringify(forRole(c.role, p))}\n\n`); }
setInterval(() => { for (const c of clients) c.write('event: beat\ndata: 1\n\n'); }, 2000).unref();

// ---------- live ----------
const links = {}; let studio = null; const songSeen = (song) => { now.song = song; if (rest.off) { lastSeen.now.song = song; think(); } else thinkSoon(); };
async function startLive() {
  if (has('pretend') && !opt('data')) throw new Error('--pretend needs its own folder: --data'); // a trial never writes in the real diary
  const from = (real) => import(DEMO ? './lib/demo.mjs' : has('pretend') && /ucnet|daw/.test(real) ? './lib/pretend.mjs' : real);
  const { ConsoleLink, listenForConsoles, neighbours } = await from('./lib/ucnet.mjs'), { MacWatch } = await from('./lib/mac.mjs'), { DawLink } = await from('./lib/daw.mjs'), { readSession, sessionStamp } = await from('./lib/superrack.mjs'), { StudioWatch } = await from('./lib/studio.mjs');
  { const found = await findReaders(); badReaders = found.bad; readers = new Readers({ devices: topo.T.devices, ids: topo.own ? PLAN.fits.more : [], hosts: Object.fromEntries(Object.entries(site.devices || {}).map(([k, d]) => [k, d?.host || null])), by: found.by, meters: METERS, change: () => { rewire(); push(); }, note: (id, text) => memory.note('Connection', `${id}: ${text}`) }); for (const b of badReaders) console.error(`readers/${b.file}: ${b.why}`); }
  for (const id of ['r24', 'c32'].filter(inPlace)) if (known.seed(id, path.join(KB, 'snapshots'), wiring.items.at(-1))) memory.note('Connections', `${id === 'r24' ? '24R' : 'SL32'}: until I see it, I show the last saved snapshot.`);
  const keep = setInterval(() => { if (!rest.off) known.save(); }, 60000); stops.push(() => { clearInterval(keep); known.save(); }); const base = stops.length;
  memory.restore(); openAlerts = memory.openBefore(); carried = new Set(openAlerts.keys());
  const hole = REAL ? gapOf(memory.recent[0]?.t) : null; { const g = hole; if (g) { memory.note('Gap', `I was not running from ${clock2(g.from)} to ${clock2(g.to)}, so I know nothing of that time.`); if (g.mac) memory.note('Gap', g.forced ? `The Mac was switched off by force and started at ${clock2(g.mac)}.` : `The Mac was started at ${clock2(g.mac)}.`); } }
  memory.note('Start', `The program has started. It only reads${METERS ? ', the signal levels too' : ''}.`);
  studio = new StudioWatch(songSeen, opt('recent')); // made here, so that a song can be chosen while the watching is stopped too
  const pause = (by) => { // the button: the links are closed, the program and the screen go on
    if (rest.off || switching) return false; switching = true; lastSeen = { now: { ...now }, flats: { ...flats }, flow, levels: METERS ? levelsNow() : null }; rec = null; now.daw = null; daw = null; recState.clear(); recorder.clear(); reminder.clear(); talking.clear(); unrecorded = null;
    for (const s of stops.splice(base)) try { s(); } catch {} for (const l of Object.values(links)) l.removeAllListeners(); clearTimeout(thinking); thinking = null; flushRaw();
    now.c32 = lastSeen.now.c32; now.r24 = lastSeen.now.r24; Object.assign(flats, lastSeen.flats); known.save(); rest.stop(by, now, flats, lastSeen.levels); lastSeen.flow = flow = null; memory.note('Watching', `Stopped (${by}). While it is stopped, the diary and the levels are not written.`);
    Promise.all(Object.values(links).map((l) => l.stop())).catch(() => {}).then(() => { for (const k of Object.keys(links)) delete links[k]; switching = false; push(); }); think(); return true;
  };
  const resume = (by) => { if (!rest.off || switching) return false; const min = rest.start(); lastSeen = null; since = Date.now(); startup?.again(); proof.clear(); Object.assign(now, { c32: null, r24: null, mac: {} }); flats.c32 = flats.r24 = null; flow = null; carried = new Set(openAlerts.keys()); memory.note('Watching', `Started again (${by}) after ${long(min)}.`); watchAll(); think(); return true; };
  watching = { pause, resume };
  if (rest.off) { const p = rest.picture(); if (p) { Object.assign(now, p.now); Object.assign(flats, p.flats); } now.mac ||= {}; lastSeen = { now: { ...now }, flats, flow: null, levels: p?.levels || null }; memory.note('Watching', 'The program has started, but watching was stopped before that. The button starts it.'); think(); }
  else watchAll();
  function watchAll() {
  if (METERS) startLevels();
  for (const [id, label, host] of [['c32', 'SL32', site.consoles?.c32 || null], ['r24', '24R', site.consoles?.r24 || null]].filter(([id]) => inPlace(id))) {
    const more = async () => { const busy = [...Object.values(links).filter((l) => l !== link && l.online).map((l) => l.at), ...Object.values(site.devices || {}).map((d) => d?.host)]; return (talked = await neighbours()).filter((h) => !busy.includes(h)); };
    const link = links[id] = new ConsoleLink({ id, host: addresses.of(id) || host, given: host, more, meters: METERS });
    link.on('found', (at) => { const first = !addresses.of(id), old = addresses.found(id, at) || (first && host !== at && host); if (old) memory.note('Connection', `${label}: found at a new address, ${old} → ${at}`); }); link.on('other', (o) => links[o.id]?.setHost(o.host));
    link.on('levels', (g) => { levels[id].add(g); box.add(id, g); if (id === 'r24' && tempo.channel) tempo.click.add(g[0]?.[tempo.channel.n - 1] || 0); });
    const model = () => { flats[id] = link.online ? link.flat : null; now[id] = link.online ? consoleModel(link.flat, id) : null; tempoWiring(); thinkSoon(); };
    link.on('online', () => { memory.note('Connection', `${label}: read ${link.flat.size} parameters`); model(); });
    link.on('list', () => { clearTimeout(link.lists); link.lists = setTimeout(model, 1000); }); link.on('offline', (why) => { memory.note('Connection', `${label}: ${why}`); known.save(); model(); });
    link.on('blocked', (code) => memory.note('Guard', `Stopped an outgoing packet ${code} to ${label}`));
    watchChanges(link, id, label, model); if (id === 'c32') watchTempo(link); link.start();
  }
  { const stop = listenForConsoles((s) => links[s.id]?.setHost(s.address)); ear = stop.ear || null; talked = []; stops.push(() => { stop(); ear = null; }); }
  readers.start(); stops.push(() => readers.stop()); if (PRESENT) thinkSoon(); // in a building where none of our devices is, nobody else would begin the first judgement
  const mac = new MacWatch((d) => { watchRecording(d); now.mac = { ...d }; thinkSoon(); }, { crossover: CROSSOVER, recordings: RECORDINGS, delayBin: path.join(LOCAL, 'bin/audio-latency'), device: NAMES.sr }); if (inPlace('mac')) mac.start(); macWatch = mac; stops.push(() => mac.stop());
  if (inPlace('song')) studio.start(); stops.push(() => studio.stop());
  const link = daw = new DawLink({ file: path.join(DATA, 'daw.json') }); let key = ''; stops.push(() => link.stop());
  link.on('state', (s) => { const first = !now.daw, k = JSON.stringify({ ...s, room: null }); now.daw = s; recState.hear(s); if (k === key && !first) return; key = k; if (first) memory.note('Recording', `Studio One tells me what it is doing: “${s.song || 'no song is open'}”, ${s.recording ? 'recording' : 'not recording'}.`); recordingTurned(now.mac, first); thinkSoon(); });
  link.on('offline', () => { now.daw = null; recState.lose(); key = ''; recordingTurned(); thinkSoon(); }); link.on('blocked', (code) => memory.note('Guard', `Stopped an outgoing packet ${code} to Studio One`)); if (inPlace('song')) link.start();
  let stamp = 0, plugs = null; const sr = () => { const s = sessionStamp(); if (s !== stamp) { const from = stamp - 2000, to = s + 2000; stamp = s; const r = readSession(undefined, NAMES.parts); if (r && !r.error) { if (now.sr && now.sr.snapshot !== r.snapshot) { if (!srLog.told(['recall'], null, null, from, to)) memory.note('SuperRack', `snapshot “${now.sr.snapshot}” → “${r.snapshot}”`); } else if (plugs) srChanged(plugChanges(plugs, r.values), from, to); plugs = r.values || null; now.sr = r; thinkSoon(); } } };
  if (inPlace('sr')) { sr(); srActs(hole?.from ?? null); } const a = setInterval(() => inPlace('sr') && sr(), 30000), c = setInterval(() => inPlace('sr') && srActs(), 3000); const b = setInterval(() => { if (now.c32 && now.mac.procs?.superrack != null) memory.learn([...factsOf(now.c32, 'SL32'), ...factsOf(now.r24, '24R')]); }, 600000);
  stops.push(() => { clearInterval(a); clearInterval(b); clearInterval(c); });
  }
}
let watching = null, switching = false;
// The recording guard: says when a recording starts and when it stops. A stop after 5 minutes may be a fault, so it is said aloud.
let rec = null, daw = null; const recorder = new RecordWatch(), recState = new RecordingState();
function watchRecording(d) {
  rec = recorder.update({ takes: d.takes, disk: d.disk, tracks: now.song ? tracksOf(now.song, now) : [], L24: METERS ? levels.r24.read() : null, L32: METERS ? levels.c32.read() : null, r24: now.r24, c32: now.c32 });
  recordingTurned(d);
}
// Does it record? The answer is put together in lib/daw.mjs from what Studio One says and what the disk shows.
function recordingTurned(d = now.mac, already = false) {
  const s = now.daw, e = recState.update({ writing: d.writing ?? null, looked: d.takes?.at || 0, running: d.procs ? d.procs.studioOne != null : null });
  if (recState.again) daw?.refresh(recState.again === 'old' ? 600000 : undefined); if (!e) return; const free = d.disk ? ` Free: ${d.disk.freeGB} GB` : '';
  if (e.start) memory.note('Recording', s ? `${already ? 'Already recording' : 'The recording started'} (Studio One said so): “${s.song || 'no name'}”, ${s.armed} of ${s.tracks} tracks${s.loop ? '. Loop is on' : ''}` : `Studio One is recording (${d.writing} files are growing)`);
  else memory.note(e.min >= 5 || recState.dropped ? 'Attention' : 'Recording', `${recState.dropped ? 'Studio One disappeared while recording. ' : ''}The recording stopped after ${e.min ? `${e.min} min` : 'less than a minute'}.${free}`); thinkSoon();
}
const recNow = () => recState.now(rec);
const dawNow = () => { if (rest.off || MODE !== 'live') return null; const s = now.daw; return s ? { state: 'on', ...s, checks: dawChecks(s) } : { state: !now.mac.procs || Date.now() - since < 30000 ? 'wait' : now.mac.procs.studioOne == null ? 'off' : 'silent' }; };
// Plays for a minute and nothing is recorded: an alert, which the Mac repeats while the playing goes on. Nothing is started from here.
function remindOf(band) {
  const was = unrecorded; unrecorded = reminder.update({ band, writing: now.daw?.recording ? Math.max(1, now.mac.writing || 0) : now.mac.writing ?? null, looked: now.mac.takes?.at || 0, studio: now.mac.procs?.studioOne != null }); if (macWatch) macWatch.eager = !!unrecorded;
  if (!was !== !unrecorded || was?.studio !== unrecorded?.studio) thinkSoon();
}
function noRecording(on, by) { if (reminder.skipped() === on) return; reminder.skip(on); unrecorded = null; memory.note('Recording', on ? `No recording today (${by}). I will not remind you, unless somebody starts a recording.` : `The reminder to record is on again (${by}).`); if (result && !rest.off) think(); else push(); }
// Levels go to the screens twice a second and, once a second, to the black box on this Mac. The diary gets only "lost" and "found again".
const levelsNow = () => ({ c32: levels.c32.read(), r24: levels.r24.read(), tempo: tempoNow(), ...(GEN && { devices: levelsThere() }) });
// what is seen of each device now, in one word: for the frames of the drawing
const there = () => Object.fromEntries(mapOf(topo.T, PLAN, { chain: result?.chain, song: rest.off ? null : now.daw, state: readers?.state, off: !!rest.off, own: topo.own }).devices.map((d) => [d.id, { level: d.level, say: d.say }]));
// { id: [[channel, dB], …] } for every device that tells its levels. Of our own consoles only where the page “Levels” is not drawn for them.
function levelsThere() { const out = {}; for (const [id, s] of Object.entries(readers?.state || {})) { const L = s.level === 'unknown' ? [] : s.channels.filter((c) => c.db !== undefined).map((c) => [c.n, c.db]); if (L.length) out[id] = L; } if (GEN === 'only') for (const p of ['r24', 'c32']) { const id = PLAN.fits.at[p], L = id && levels[p].read(); if (L) out[id] = L.ch.map((c) => [c.n, c.in]); } return out; }
function startLevels() {
  let key = 'null'; const watch = new LossWatch(), closed = new MutedWatch(), stereo = new StereoWatch();
  const a = setInterval(() => { if (!clients.size) return; const d = `event: levels\ndata: ${JSON.stringify(levelsNow())}\n\n`; for (const c of clients) if (c.role !== 'view' && c.role !== 'music') c.write(d); }, 500);
  const b = setInterval(() => { const both = now.c32 && now.r24, trace = both ? traceChannels(now.c32, now.r24, now.sr) : [], L32 = levels.c32.read(), L24 = levels.r24.read(), m = both && closed.update({ trace, c32: now.c32, L32, L24 }), came = both && L32?.mainPlaying && L24?.mainPlaying && mainLink(now.c32, now.r24), apart = both ? stereo.update(stereoPairs(now.r24, now.sr), L24) : []; let f = watch.update(both ? flowOf(trace, L32, L24) : null); if (m || apart.length) f = { ...f, ...m, apart }; const k = JSON.stringify(f && [f.lost, f.mainLost, f.voices, f.bands?.map((x) => x.name), f.apart?.map((x) => x.id)]);
    if (L32?.mainPlaying || L24?.ch.some((x) => x.strong)) lastPlay = Date.now(); if (came) { const first = Date.now() - heard > 60000; heard = Date.now(); if (first) setTimeout(thinkSoon, 6000).unref(); } else if (f?.mainLost) heard = 0;
    if (k !== key) { key = k; flow = f; thinkSoon(); } remindOf(both ? bandOf({ trace, c32: now.c32, L24 }) : []); }, 2000);
  let said = ''; const m = setInterval(() => { const mus = [...clients].filter((x) => x.role === 'music'); if (!mus.length) return; const k = JSON.stringify(tempoShort()); if (k === said) return; said = k; for (const x of mus) x.write(`event: tempo\ndata: ${k}\n\n`); }, 1000); stops.push(() => clearInterval(m));
  const c = setInterval(() => { const n = tempo.click.read(); const done = tempo.taps.update(n); if (!done.length) return; memory.saveTaps(tempo.taps.items);
    for (const x of done) memory.note('Tempo', x.click ? `tapped delay ${x.ms} ms, the click is at ${x.click} ms (${Math.round(60000 / x.click)} per minute): ${x.name}, difference ${x.off > 0 ? '+' : ''}${x.off} ms (${x.pct}%)` : `tapped delay ${x.ms} ms, but I did not catch a click`); }, 1000);
  const names = (m) => (m?.channels || []).map((x) => x.name || ''); box.packOld();
  const d = setInterval(() => { if (now.c32 && now.r24) box.name(names(now.r24), names(now.c32)); const was = box.error; box.flush(); if (box.error && !was) memory.note('Attention', `The levels are not written: ${box.error}`); }, 10000);
  const e = setInterval(() => box.packOld(), 3600000);
  stops.push(() => { clearInterval(a); clearInterval(b); clearInterval(c); clearInterval(d); clearInterval(e); box.close(); box.flush(); });
}
// The click: a 24R channel with "click" in its name. The delay: the first effect on the 32 that has a delay time.
function tempoNow() { const r = tempo.click.read(); return { ...r, channel: tempo.channel, delay: tempo.delay && { ...tempo.delay, ...(r.state === 'steady' && nearest(tempo.delay.ms, r.ms)) }, taps: tempo.taps.items.slice(-12).reverse() }; }
function tempoWiring() {
  const c = now.r24?.channels.find((x) => /click|клик/i.test(x.name)); tempo.channel = c ? { n: c.n, name: c.name } : null;
  const f = flats.c32; tempo.fx = null; tempo.delay = null; if (f) for (let i = 1; i <= 8; i++) { const v = f.get(`fx/ch${i}/plugin/delay`)?.value; if (typeof v === 'number') { tempo.fx = i; tempo.delay = { fx: i, ms: Math.round(tapMs(v)) }; break; } }
}
const tempoShort = () => { const t = tempoNow(); return { state: t.state, ms: t.ms, last: t.last, channel: !!t.channel }; }; // for a musician: only the tempo of the click
let tapping = null;
function watchTempo(link) { link.on('change', ({ path: p, to }) => { if (!tempo.fx || p !== `fx/ch${tempo.fx}/plugin/delay` || typeof to !== 'number') return; const t = Date.now(); tempo.delay = { fx: tempo.fx, ms: Math.round(tapMs(to)) }; clearTimeout(tapping); tapping = setTimeout(() => { if (METERS) { tempo.taps.tap(tapMs(to), t); memory.saveTaps(tempo.taps.items); } }, 2500); }); }
// Every single change also goes, unfiltered, to a local file on this Mac (not in Dropbox) for later analysis.
const RAW = REAL ? path.join(LOCAL, 'monitor-raw') : path.join(DATA, 'raw'); const raw = [];
function flushRaw() { if (!raw.length) return; const lines = raw.splice(0); if (!attempt('raw', () => { fs.mkdirSync(RAW, { recursive: true }); fs.appendFileSync(path.join(RAW, `${dayKey(new Date())}.jsonl`), lines.join('\n') + '\n'); })) raw.unshift(...lines.slice(-50000)); }
setInterval(flushRaw, 10000).unref();
const clock2 = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return `${d.getDate()}.${p(d.getMonth() + 1)}. ${p(d.getHours())}:${p(d.getMinutes())}`; };
// What was touched in SuperRack. Its own log tells most of it at once; the settings of the plugins are seen when it saves the session: one line for a rack in the diary, every number in the local file.
const srLog = new SuperRackLog(undefined, () => { const L = []; for (const r of now.sr?.racks || []) L[r.rack - 1] = r.name; return L; });
function srChanged(all, from, to) {
  const t = Date.now(), list = all.filter((c) => c.what === 'values' || !srLog.told(c.what === 'on' || c.what === 'off' ? ['in'] : ['add', 'remove', 'move'], c.rack, c.name, from, to));
  for (const l of plugLines(list, (c) => srLog.when(c.rack, c.name, from, to))) memory.note('SuperRack', l); for (const c of all) for (const [i, was, is] of c.list) raw.push(JSON.stringify({ t, c: 'sr', p: `${c.rack}/${c.slot}/${c.name}/${i}`, from: was, to: is }));
}
function srActs(since = null) { const r = srLog.poll(Date.now(), since); for (const a of r.acts) raw.push(JSON.stringify({ ...a, c: 'srlog' })); for (const [text, t] of r.lines) memory.note('SuperRack', text, new Date(t)); if (r.starts.length) memory.note('SuperRack', `started while I was not watching: ${r.starts.map((t) => new Date(t).toTimeString().slice(0, 5)).join(', ')}`); }
// When a trouble is over, everything about it is put on one page, so that a person or Claude can look for the cause later.
const trouble = new TroubleWatch(); setInterval(() => { if (result && !rest.off) { watchTrouble(result.resting ? [] : result.alerts); if (startup) thinkSoon(); } }, 15000).unref();
function watchTrouble(alerts, end = false) {
  if (MODE !== 'live') return; const on = !end && alerts.some((a) => a.verdict !== 'normal' && a.id !== 'talkback-hall' && (a.level === 'crit' || a.stops || /^offline-/.test(a.id))), t = Date.now(), x = end ? trouble.finish(t) : trouble.update(on, t); if (!x) return;
  try {
    memory.flush(); box.flush(); flushRaw(); const all = known.all(now), sees = all.c32 && all.r24, g = gather({ dirs: { levels: box.dir, raw: RAW, diary: path.join(DATA, 'diary') }, day: dayKey(new Date(x.to)), ...x, trace: sees ? traceChannels(all.c32, all.r24, all.sr) : null, c32: sees ? all.c32 : null });
    const say = short(g), worst = g.phases.filter((p) => bad(p.k)).reduce((s, p) => s + p.to - p.from, 0); if (worst < 15000) return; const d = new Date(x.from), p = (n) => String(n).padStart(2, '0'), name = `${dayKey(d)}_${p(d.getHours())}-${p(d.getMinutes())}.md`;
    if (attempt('incident', () => { const dir = path.join(DATA, 'incidents'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), page(g)); })) memory.note('Trouble', `${clock2(x.from)} to ${clock2(x.to)}: ${say.join('; ')}. The whole story: incidents/${name}`);
  } catch (e) { console.error('incident', e.message); }
}

// One diary line per finished move, not one per step of a moving fader. Faders are collected until the hands rest for 12 s (at most a minute), so that mixing is a line now and then.
function watchChanges(link, id, label, model) {
  const waiting = new Map(), riding = new Map(); let timer = null, rest = null, since = 0;
  link.on('change', ({ path: p, from, to }) => {
    raw.push(JSON.stringify({ t: Date.now(), c: id, p, from, to }));
    if (/^talkback\/ch1\/(mute|lr)$/.test(p)) model(); // told at once, not after the hands rest
    const kind = kindOf(p); if (!kind) return;
    const strip = p.split('/').slice(0, 2).join('/'); const key = kind === 'tone' ? `${strip}/tone` : p;
    const box = kind === 'fader' ? riding : waiting, w = box.get(key); box.set(key, { kind, strip, path: p, from: w ? w.from : from, to });
    if (kind !== 'fader') { clearTimeout(timer); timer = setTimeout(() => flush(waiting), 2500); return; }
    const now = Date.now(); since ||= now; clearTimeout(rest); rest = setTimeout(() => flush(riding), Math.max(0, Math.min(12000, since + 60000 - now)));
  });
  const flush = (box) => {
    if (waiting.has('presets/loaded_scene_title') || waiting.has('presets/loaded_project_title')) { for (const [k, w] of riding) waiting.set(k, w); riding.clear(); clearTimeout(rest); since = 0; } // a scene moves the faders too: one line for all
    const all = [...box.values()].filter(moved); box.clear(); if (box === riding) since = 0;
    if (all.length && startup?.booting(id)) memory.note('Switching on', `${label} sets itself: ${all.length === 1 ? 'one setting' : `${all.length} settings`}. Every one is in the raw log.`);
    else for (const line of diaryLines(all, (strip) => link.flat.get(`${strip}/username`)?.value || strip, label)) memory.note('Change', line);
    if (all.length) model();
  };
  stops.push(() => { clearTimeout(timer); clearTimeout(rest); flush(waiting); flush(riding); });
}

// ---------- replay ----------
function startReplay() {
  replay = JSON.parse(fs.readFileSync(path.join(HERE, 'replay', 'incident-2026-12-22.json'), 'utf8'));
  replay.i = 0; showFrame(0);
}
function showFrame(i) {
  const f = replay.frames[i]; if (!f) return false;
  const load = (file, id) => { flats[id] = file ? dropPrivate(flatten(JSON.parse(fs.readFileSync(path.join(HERE, 'replay/snapshots', file), 'utf8')).state.internal)) : null; return consoleModel(flats[id], id); };
  replay.i = i; clock = Date.parse(f.time); now.c32 = load(f.c32, 'c32') || null; now.r24 = load(f.r24, 'r24') || null; now.mac = f.mac || {}; now.sr = f.sr === false ? null : replay.superrack; think(); return true;
}

// ---------- web ----------
const APP = ['base.css', 'app.css', 'cables.css', 'live.js', 'app.js', 'before.js', 'onair.js', 'after.js', 'system.js', 'map.js', 'card.js', 'note.js', 'draft.js', 'patch.js', 'plan.js', 'graph.js', 'roads.js', 'roads.css', 'manual.js', 'hold.js', 'qr.js'];
const PAGES = { '/': 'app/index.html', '/phone': 'app/phone.html', '/ears': 'app/ears.html', '/screen': 'app/screen.html', '/pair': 'app/pair.html', ...Object.fromEntries(APP.map((f) => [`/app/${f}`, `app/${f}`])),
  ...Object.fromEntries(['app.webmanifest', 'icon-180.png', 'icon-512.png'].map((f) => [`/${f}`, `ui/${f}`])),
  // The addresses of the look before 28.12.2026. A program of that time asks for them before it accepts a newer version. Where its files are still in ui/, it still opens.
  ...Object.fromEntries([['old', 'index.html', 'index.html'], ['style.css', 'style.css', 'base.css'], ...['graph.js', 'live.js', 'patch.js', 'plan.js', 'hold.js', 'manual.js'].map((f) => [f, f, f])].map(([u, was, now]) => [`/${u}`, fs.existsSync(path.join(HERE, 'ui', was)) ? `ui/${was}` : `app/${now}`])) };
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const OPEN = new Set(['/pair', '/app/base.css', '/app/live.js', '/app.webmanifest', '/icon-180.png', '/icon-512.png']); // may be seen before pairing
// A file as it is, or the part of it that was asked for: a manual of 20 MB is read page by page.
const PDFJS = path.join(VENDOR, 'pdfjs-dist');
const PART = { '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm' };
const pdfPart = (p) => (/^build\/pdf(\.worker)?\.min\.mjs$/.test(p) ? path.join(PDFJS, 'legacy', p) : /^(cmaps\/[\w-]+\.bcmap|standard_fonts\/[\w-]+\.(pfb|ttf)|wasm\/[\w-]+\.(wasm|js)|iccs\/[\w-]+\.icc)$/.test(p) ? path.join(PDFJS, p) : null);
function sendFile(req, res, file, type) {
  let size; try { size = fs.statSync(file).size; } catch { res.writeHead(404); return res.end(); }
  const head = { 'content-type': type || PART[path.extname(file)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' }; const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let from = 0, to = size - 1; if (m && (m[1] || m[2])) { if (m[1]) { from = Number(m[1]); if (m[2]) to = Math.min(to, Number(m[2])); } else from = Math.max(0, size - Number(m[2])); if (from > to) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); } head['content-range'] = `bytes ${from}-${to}/${size}`; }
  res.writeHead(head['content-range'] ? 206 : 200, { ...head, 'content-length': to - from + 1 }); const s = fs.createReadStream(file, { start: from, end: to }); s.on('error', () => res.destroy()); res.on('close', () => s.destroy()); s.pipe(res);
}
const VIEW = new Set(['/phone', '/screen', '/app/hold.js', '/api/state', '/api/events']); // all that a volunteer's device may open
const MUSIC = new Set([...VIEW, '/ears', '/api/ears', '/api/help']); // a musician also sees the in-ear mixes; nobody can move them from here
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
let bonjour = ''; try { bonjour = execFileSync('/usr/sbin/scutil', ['--get', 'LocalHostName'], { encoding: 'utf8', timeout: 3000 }).trim().toLowerCase(); } catch {}
const cookieOf = (key) => `nb=${key}; Path=/; HttpOnly; SameSite=Strict; Max-Age=15552000`; // half a year from the last visit
const lanUrls = () => [...(bonjour ? [`http://${bonjour}.local:${PORT}`] : []), ...lanAddresses().map((a) => `http://${a.address}:${PORT}`)];
const handler = async (req, res) => {
  const url = new URL(req.url, 'http://localhost'); const json = (code, v) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };
  const host = String(req.headers.host || '').toLowerCase(), far = !isLoopback(req.socket.remoteAddress);
  if (!HOSTS.has(host) && !(LAN && lanUrls().includes(`http://${host}`))) return json(403, { error: 'host' });
  if (far && !(LAN && lanAddresses().some((a) => sameNet(String(req.socket.remoteAddress).replace(/^::ffff:/, ''), a)))) return json(403, { error: 'network' });
  const me = access.who(req);
  if (url.pathname === '/api/pair' && req.method === 'POST') { /* checked below, together with the other posts */ }
  else if (!me && !OPEN.has(url.pathname)) { if (req.method === 'GET' && !url.pathname.startsWith('/api/')) { res.writeHead(302, { location: '/pair' }); return res.end(); } return json(401, { error: 'pair' }); }
  else if (me?.role === 'view' && !VIEW.has(url.pathname) && !OPEN.has(url.pathname)) { if (req.method === 'GET' && url.pathname === '/') { res.writeHead(302, { location: '/phone' }); return res.end(); } return json(403, { error: 'role' }); }
  else if (me?.role === 'music' && !MUSIC.has(url.pathname) && !OPEN.has(url.pathname)) { if (req.method === 'GET' && url.pathname === '/') { res.writeHead(302, { location: '/ears' }); return res.end(); } return json(403, { error: 'role' }); }
  if (req.method === 'GET') {
    if (url.pathname === '/api/ears') { const seen = known.all(now), d = devices(); return json(200, { old: rest.off ? 'off' : d.r24?.s === 'old' ? 'r24' : null, at: d.r24?.at || null, list: earsOf(seen) }); }
    if (PAGES[url.pathname]) { const f = PAGES[url.pathname]; const own = f.endsWith('.html') && me?.id && access.key(req); if (own) res.setHeader('set-cookie', cookieOf(own)); /* a phone that is used is not asked for a code again */ res.writeHead(200, { 'content-type': TYPES[path.extname(f)], 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'" }); return res.end(fs.readFileSync(path.join(HERE, f))); }
    if (url.pathname === '/api/patch') return json(200, { key: patch.key, patch: JSON.parse(patch.text) });
    if (url.pathname === '/api/recordings') { if (studio && !studio.file) try { studio.look(); } catch {} const dirs = [...new Set([studio?.file && path.dirname(studio.file), RECORDINGS].filter(Boolean))]; return json(200, { places: dirs.map((d) => recordings(d)).filter((x) => x.total || x.folders.length).sort((a, b) => (b.takes[0]?.at || 0) - (a.takes[0]?.at || 0)), disk: disk(dirs[0]) }); } // names, sizes and times of what is recorded; nothing is opened for writing
    if (url.pathname === '/api/topology') return json(200, { own: topo.own, readers: badReaders, ...mapOf(topo.T, PLAN, { chain: result?.chain, song: rest.off ? null : now.daw, state: readers?.state, off: !!rest.off, own: topo.own }) });
    if (url.pathname === '/api/wires') { if (GEN && !wires.view) rewire(); return json(200, { general: GEN, key: wires.key, view: wires.view }); } // the road of every sound in another building
    if (url.pathname === '/api/versions') return json(200, { rows: guide.versions(), firmware: { c32: now.c32?.firmware || null, r24: now.r24?.firmware || null } });
    if (url.pathname === '/api/history') { const q = (k) => Number(url.searchParams.get(k)), to = q('to') || Date.now(), from = q('from') || to - 600000, want = (url.searchParams.get('ch') || '').split(',').filter((k) => /^([abc]([1-9]|[12]\d|3[0-2])|[rm]1)$/.test(k)).slice(0, 12); if (!want.length || !(to > from) || to - from > 2 * 864e5) return json(400, { error: 'range' }); return json(200, box.read(from, to, want, 600)); }
    if (url.pathname === '/api/state') return json(200, forRole(me.role));
    if (url.pathname === '/api/alerts') return json(200, { ready: !rest.off && !!result && Date.now() - since > 45000, alerts: urgent(false).map((a) => (a.id === 'not-recording' ? { ...a, id: `${a.id}-${unrecorded?.turn || 1}` } : a)) }); // what the Mac app shows as a quiet notification
    if (url.pathname === '/api/since') { const g = baselines.read(url.searchParams.get('id')); return g ? json(200, { at: g.at, ...compare(g, flats) }) : json(404, { error: 'baseline' }); }
    if (url.pathname === '/api/wiring/diff') { const a = wiring.get(url.searchParams.get('from')), seen = known.all(now), b = url.searchParams.get('to') === 'now' ? { map: wiringOf(seen), full: allWires(seen) } : wiring.get(url.searchParams.get('to')); return a && b?.map ? json(200, a.full && b.full ? differAll(a.full, b.full, seen) : diffWiring(a.map, b.map)) : json(404, { error: 'wiring' }); }
    if (url.pathname === '/api/was') { const was = wasOf(url.searchParams.get('id')); return was ? json(200, was) : json(404, { error: 'wiring' }); } // “Before”: the picture of an earlier day and what is different now
    if (url.pathname === '/api/note') { const f = url.searchParams.get('f'); if (!NOTES.includes(f)) return json(404, { error: 'note' }); let text; try { text = fs.readFileSync(path.join(KB, f), 'utf8'); } catch { return json(404, { error: 'note' }); } return json(200, { f, text }); }
    if (url.pathname === '/api/card') { const c = cardOf(known.all(now), url.searchParams.get('id'), brokenOf(result?.chain)); if (!c) return json(404, { error: 'channel' }); const d = devices(); return json(200, { ...c, old: Object.keys(d).filter((k) => d[k].s === 'old' && k !== 'song') }); }
    if (url.pathname === '/api/days') return json(200, { days: days(DATA) });
    if (url.pathname === '/api/day') { memory.flush(); const day = url.searchParams.get('d'), hit = dayCache.get(day), today = day === dayKey(new Date()); if (hit && (hit.done || (today && Date.now() - hit.at < 60000))) return json(200, hit.v); const v = dayOf(DATA, day, box); if (!v) return json(404, { error: 'day' }); dayCache.set(day, { at: Date.now(), done: !today, v }); return json(200, v); }
    if (url.pathname === '/api/help') return json(200, { key: guide.key, rules: guide.read().filter((r) => /^Playing live/.test(r.group) || /^A musician alone|delay in the ears|in the IEM/.test(r.title)).map(({ id, group, title, steps, why, care }) => ({ id, group, title, steps, why, care })) }); // for a musician: the rules that are for a musician
    if (url.pathname === '/api/params') { const f = flats[url.searchParams.get('c')]; const q = (url.searchParams.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean); if (!f) return json(200, { total: 0, found: 0, items: [] }); const hit = [...f].filter(([k, e]) => q.every((w) => k.toLowerCase().includes(w) || String(e.value).toLowerCase().includes(w))); return json(200, { total: f.size, found: hit.length, items: hit.slice(0, 200).map(([k, e]) => ({ k, v: e.value, real: e.range && typeof e.value === 'number' ? Math.round((e.range.min + e.value * (e.range.max - e.range.min)) * 100) / 100 : undefined, unit: e.range?.units })) }); }
    if (url.pathname === '/api/search') { const q = url.searchParams.get('q') || ''; return json(200, { rules: guide.search(q), hits: search(sections, q) }); }
    if (url.pathname === '/api/guide') return json(200, { key: guide.key, rules: guide.read(), books: guide.books() });
    if (url.pathname === '/manual') return sendFile(req, res, guide.path(url.searchParams.get('f') || ''), 'application/pdf');
    if (url.pathname.startsWith('/help/')) { let rel; try { rel = decodeURIComponent(url.pathname.slice(6)); } catch { rel = ''; } const i = rel.indexOf('/'), f = helpFile(rel.slice(0, i), rel.slice(i + 1)); if (!f || path.extname(f) !== '.htm') return sendFile(req, res, f, f && HELP[path.extname(f).toLowerCase()]); let html; try { html = helpPage(fs.readFileSync(f, 'utf8')); } catch { return json(404, { error: 'not found' }); } res.writeHead(200, { 'content-type': HELP['.htm'], 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'" }); return res.end(html); }
    if (url.pathname.startsWith('/pdfjs/')) return sendFile(req, res, pdfPart(url.pathname.slice(7)), null);
    if (url.pathname === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); if (clients.size >= 40) return res.end(); res.role = me.role; res.device = me.id; res.write(`data: ${JSON.stringify(forRole(me.role))}\n\n`); if (rest.off && lastSeen?.levels && me.role !== 'view' && me.role !== 'music') res.write(`event: levels\ndata: ${JSON.stringify(lastSeen.levels)}\n\n`); clients.add(res); req.on('close', () => clients.delete(res)); return; }
    return json(404, { error: 'not found' });
  }
  if (req.method === 'POST') { // these write only into the monitor's own memory
    const from = req.headers.origin; if ((from && from.toLowerCase() !== `http://${host}`) || !/^application\/json/.test(req.headers['content-type'] || '')) return json(403, { error: 'origin' });
    let body = ''; for await (const c of req) { body += c; if (body.length > 10000) return json(413, { error: 'too big' }); }
    let b; try { b = JSON.parse(body); } catch {} if (!b || typeof b !== 'object' || Array.isArray(b)) return json(400, { error: 'I did not understand the request.' });
    if (url.pathname === '/api/pair') { const r = access.pair(b.code, b.name); if (r.error) return json(403, { error: r.error }); memory.note('Access', `A device was let in: “${r.device.name}” (${ROLES[r.device.role]})`); push(); res.setHeader('set-cookie', cookieOf(r.key)); return json(200, { role: r.device.role }); }
    if (url.pathname === '/api/update') { if (me.role !== 'owner') return json(403, { error: 'role' }); return json(200, { ok: takeNew() }); } // only from this Mac
    if (url.pathname === '/api/watch') { if (me.role !== 'owner') return json(403, { error: 'role' }); if (!watching) return json(409, { error: 'There is nothing to stop in a replay.' }); return json((b.on ? watching.resume : watching.pause)('Mac') ? 200 : 409, { off: rest.off }); } // our own watching, never the consoles
    if (url.pathname.startsWith('/api/access/')) { if (me.role !== 'owner') return json(403, { error: 'role' }); // only from this Mac
      if (url.pathname === '/api/access/code') { const c = access.newCode(b.role); return c ? json(200, c) : json(400, { error: 'role' }); }
      if (url.pathname === '/api/access/revoke') { const ok = access.revoke(b.id); for (const c of clients) if (c.device === b.id) c.end(); if (ok) memory.note('Access', 'A device was removed'); push(); return json(ok ? 200 : 404, { ok }); } return json(404, { error: 'not found' }); }
    if (rest.off && ['/api/preflight', '/api/good'].includes(url.pathname)) return json(409, { error: 'Watching is stopped. Start it, so that I see the real state.' });
    if (url.pathname === '/api/preflight') { if (!result) return json(409, { error: 'Still collecting data' }); const g = baselines.read(baselines.list()[0]?.id); const r = preflight(result, { people: EYES, places: PRESENT, mac: now.mac, sr: now.sr, daw: now.daw, tracks: now.song?.tracks?.filter((t) => t.rec).length || 0, since: g ? compare(g, flats) : null }); memory.note('Check', r.text); push(); return json(200, { at: Date.now(), ...r }); }
    if (url.pathname === '/api/good') { if (!flats.c32 || !flats.r24) return json(409, { error: 'I have to see both consoles to remember the whole state.' }); const id = baselines.save(flats), said = String(b.note || '').trim().slice(0, 500); memory.note('Remembered', `A person said that everything works. I wrote down all settings to compare with.${said ? ` Also said what is wrong: ${said}` : ''}`); push(); return json(200, { id }); }
    if (url.pathname === '/api/judge') { const a = result?.alerts.find((x) => x.id === b.id); if (!a || !['normal', 'problem'].includes(b.verdict)) return json(404, { error: 'alert' }); if (a.id === 'not-recording') { if (b.verdict === 'normal') noRecording(true, me.role === 'owner' ? 'Mac' : me.name); return json(200, { ok: true }); } memory.judge(a, b.verdict, b.note); think(); return json(200, { ok: true }); }
    if (url.pathname === '/api/norec') { if (b.on === 'later') { reminder.later(); if (unrecorded) { unrecorded = null; memory.note('Recording', `The reminder to record is put off for 30 minutes (${me.role === 'owner' ? 'Mac' : me.name}).`); if (result && !rest.off) think(); } return json(200, { ok: true }); } if (typeof b.on !== 'boolean') return json(400, { error: 'on' }); noRecording(b.on, me.role === 'owner' ? 'Mac' : me.name); return json(200, { ok: true, skip: reminder.skipped() }); } // our own reminder, never Studio One
    if (url.pathname === '/api/comment') { const ok = memory.comment(b.id, b.text, me.role === 'owner' ? (b.by === 'Claude' ? 'Claude' : 'Mac') : me.name); push(); return json(ok ? 200 : 400, { ok }); }
    if (url.pathname === '/api/solve') { const ok = memory.solve(b.id, me.role === 'owner' ? 'Mac' : me.name); push(); return json(ok ? 200 : 404, { ok }); }
    if (url.pathname === '/api/answer') { const ok = memory.answer(b.id, b.text || ''); push(); return json(ok ? 200 : 404, { ok }); }
    if (url.pathname === '/api/change') { const r = known.answer(b.id, b.rev, b.mine === true, b.why, me.role === 'owner' ? 'Mac' : me.name); if (r.line) { memory.note('Connections', r.line); think(); } return json(r.ok ? 200 : 409, r); }
    if (url.pathname === '/api/ask') { const text = String(b.text || '').trim().slice(0, 500); if (!text) return json(400, { error: 'empty' }); memory.ask(`user-${Date.now()}`, text, { to: 'Claude', why: 'Asked by a person on the screen' }); push(); return json(200, { ok: true }); }
    if (url.pathname === '/api/wiring/mark') { const ok = wiring.mark(b.id, b.good === true, b.note); if (ok) memory.note('Connections', `the arrangement of ${b.id} ${b.good ? 'is marked as working' : 'is no longer marked as working'}`); push(); return json(ok ? 200 : 404, { ok }); }
    if (url.pathname === '/api/song') { if (rest.off && !studio?.files) try { studio?.look(); } catch {} return json(studio?.choose(Number(b.i)) ? 200 : 404, { ok: true }); } // which song is looked at; the song itself is never touched
    if (url.pathname === '/api/draft') { try { const off = Object.entries(devices()).filter(([id, d]) => d.s === 'old' && id !== 'song').map(([id]) => ({ r24: '24R', c32: 'SL32', sr: 'SuperRack' })[id]); return json(200, { ...applyDraft(known.all(now), b.changes), ...(off.length && { old: off }) }); } catch (e) { return json(400, { error: e.message }); } } // calculation only, nothing is sent anywhere
    if (url.pathname === '/api/whatif') { const seen = known.all(now), d = devices(), old = ['r24', 'c32', 'sr'].filter((k) => d[k]?.s === 'old'), list = b.preset === 'net' ? allToNetwork(seen.c32) : b.changes; try { return json(200, { ...whatIf(seen, list), changes: list, key: patch.key, old: old.map((k) => ({ id: k, at: d[k].at })) }); } catch (e) { return json(400, { error: e instanceof TypeError ? 'I cannot work out this change.' : e.message }); } } // the draft: calculation only, nothing is sent anywhere
    if (url.pathname === '/api/try') { if (!GEN) return json(409, { error: 'This building has a draft of its own.' }); if (!wires.view) rewire(); try { return json(200, tryOut(topo.T, CARDS, wires.state, b.changes)); } catch (e) { return json(400, { error: e instanceof TypeError ? 'I cannot work out this change.' : e.message }); } } // calculation only, nothing is sent anywhere
    if (url.pathname === '/api/ack') { const a = result?.alerts.find((x) => x.id === b.id); if (!a) return json(404, { error: 'alert' }); if (!acks.has(a.id)) { const by = me.role === 'owner' ? 'Mac' : me.name; acks.set(a.id, { by, at: Date.now() }); a.seen = acks.get(a.id); memory.note('Seen', `“${a.title}” (${by})`); push(); } return json(200, { ok: true }); }
    if (url.pathname === '/api/frame' && replay) return json(showFrame(Number(b.i)) ? 200 : 404, { ok: true });
  }
  return json(405, { error: 'method' });
};
const safely = (req, res) => handler(req, res).catch((e) => { console.error(e); try { res.writeHead(500); res.end(); } catch {} });
const server = http.createServer(safely);
// One extra listener per church-network address. Checked every 30 s, because the address of the Mac can change.
const far = new Map();
function listenLan() { const want = new Set(lanAddresses().map((a) => a.address)); for (const [ip, s] of far) if (!want.has(ip)) { s.close(); far.delete(ip); } for (const ip of want) if (!far.has(ip)) { const s = http.createServer(safely); s.on('error', () => far.delete(ip)); s.listen(PORT, ip); far.set(ip, s); } }
const stops = [];
// A new version: only the screen changed = the pages load again and nothing stops. Otherwise it is tried apart first, then this program ends and the window app starts the new one.
function takeNew() {
  const o = versions.offer; if (!o || o.busy) return false;
  if (o.kind === 'ui') { versions.takeUi(); memory.note('New version', `Only the screens changed: ${o.note}`); push(); return true; }
  if (!GUARDED) return false; o.busy = true; delete o.error; push();
  trial(HERE).then((bad) => { if (bad) { o.busy = false; o.error = bad; memory.note('New version', `It did not pass the trial and was not loaded. The present one goes on. (${bad})`); return push(); } shutdown(`Loading a new version: ${o.note}`); });
  return true;
}
{ const t = setInterval(() => { if (versions.look()) push(); }, 10000); t.unref(); }
if (GUARDED) setInterval(() => { if (process.ppid === 1) shutdown(); }, 2000).unref(); // the guard is gone: make room for the monitor that the next guard starts
let ending = false;
async function shutdown(why) { if (ending) return; ending = true; watchTrouble([], true); for (const s of stops) try { s(); } catch {} await Promise.all(Object.values(links).map((l) => l.stop())); if (MODE === 'live') memory.note(typeof why === 'string' && why.includes(':') ? 'New version' : 'End', typeof why === 'string' && why.includes(':') ? why : 'The program was stopped.'); flushRaw(); memory.close(); process.exit(0); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
if (opt('minutes')) setTimeout(shutdown, Number(opt('minutes')) * 60000);
process.on('uncaughtException', (e) => { if (e.code === 'EADDRINUSE') { console.error(`The program is already running on port ${PORT}.`); process.exit(1); } console.error(e); try { memory.note('Error', `The program stopped: ${e.code || e.message}`); memory.flush(); } catch {} process.exit(1); });
server.listen(PORT, '127.0.0.1', () => { if (LAN) { listenLan(); setInterval(listenLan, 30000).unref(); } console.log(`Light Audio (${MODE}): http://localhost:${PORT}   memory: ${DATA}`); (MODE === 'live' ? startLive : startReplay)(); });
