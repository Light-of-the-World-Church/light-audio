// test-new.mjs: what the look of 28.12.2026 and its engine must keep. Nothing real is touched, no network besides this Mac.
//   node --test test-new.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import vm from 'node:vm'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { flatten, dropPrivate, consoleModel } from './lib/state.mjs'; import { patchOf, mainBy } from './lib/patch.mjs'; import { whatIf, applyChanges, allToNetwork, sayChange } from './lib/whatif.mjs'; import { hearsOf, heardOn, loopsOf } from './lib/loops.mjs'; import { cardOf, cards } from './lib/card.mjs';
import { days, linesOf, storyOf, quietOff, dayOf, titleOf } from './lib/day.mjs'; import { WiringLog, wiringOf, allWires, differAll, diffWiring } from './lib/wiring.mjs'; import { stamp } from './lib/version.mjs'; import { lanAddresses, ROLES } from './lib/access.mjs';
import { site } from './lib/site.mjs'; import { inventory, sources } from './tools/ui-inventory.mjs'; import { askAll, lost } from './tools/api-shape.mjs'; import { translate, dictionary, check, build } from './tools/lang.mjs';
site.avb = { '000A92FFFE000024': 'r24', '000A92FFFE000032': 'c32', AAAAAAAAAAAA0000: 'mac' }; // the numbers of the invented consoles, whatever site.json says
const HERE = path.dirname(fileURLToPath(import.meta.url)), at = (...p) => path.join(HERE, ...p), text = (f) => fs.readFileSync(at(f), 'utf8'), golden = (f) => JSON.parse(text(`golden/${f}.json`));
const R = JSON.parse(text('replay/incident-2026-12-22.json')), load = (f, id) => f && consoleModel(dropPrivate(flatten(JSON.parse(fs.readFileSync(at('replay/snapshots', f), 'utf8')).state.internal)), id);
const F3 = R.frames[3], seen = { c32: load(F3.c32, 'c32'), r24: load(F3.r24, 'r24'), sr: R.superrack, mac: F3.mac }, copy = () => structuredClone(seen);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nn-'));

// ---------- the pages ----------
const APP = sources(at('app')), ALL = Object.values(APP).join('\n');
// What has another place or another name in the new look. On the left the old one, on the right where it is now. Every right side has to exist.
const MOVED = {
  ids: { diff: 'sinceout', draft: 'side', draftout: 'side', drill: 'card', tabs: 'places' },
  acts: { clear: 'd', live: 'live', since: 'clock', tab: 'go', theme: 't', touch: null },
  routes: { '/api/draft': '/api/whatif', '/api/wiring/diff': '/api/was' },
};
// The old look was in Bulgarian, so its sentences are looked for in the Bulgarian copy of the new one.
const REWORDED = golden('reworded'), IN_BG = Object.entries(APP).map(([f, t]) => translate(`app/${f}`, t, dictionary('bg'))).join('\n');
test('look: every place, action, address and remembered choice of the old look is in the new one', () => {
  const was = golden('ui'), is = inventory(at('app'));
  for (const k of ['ids', 'acts', 'routes', 'prefs']) { const have = new Set(is[k]), M = MOVED[k] || {}; for (const x of was[k]) if (!have.has(x)) { assert.ok(x in M, `${k}: “${x}” is gone and nobody says where`); if (M[x]) assert.ok(have.has(M[x]) || ALL.includes(`data-${M[x]}`) || ALL.includes(M[x]), `${k}: “${x}” should now be “${M[x]}”, but that does not exist`); } }
});
test('look: every sentence of the old look is still said, or said in other words', () => {
  const code = /^\(|px|\/\.$|^няма сигнал/, gone = golden('ui').texts.filter((t) => !code.test(t) && !IN_BG.includes(t));
  for (const t of gone) { const now = REWORDED[t]; assert.ok(now, `lost: “${t}”`); assert.ok(IN_BG.includes(now) || /разлики спрямо/.test(now) && /спрямо предишната/.test(IN_BG), `“${t}” should now be “${now}”, but nobody says it`); }
});
test('look: the scripts live together, and each id a script asks for exists', () => {
  const html = APP['index.html'], files = [...html.matchAll(/<script src="\/app\/([\w-]+\.js)"/g)].map((m) => m[1]); assert.ok(files.length >= 13);
  assert.doesNotThrow(() => new vm.Script(files.map((f) => APP[f]).join('\n')), 'a name is declared twice'); // the browser would drop a whole file
  const page = html + files.map((f) => APP[f]).join('\n'), ids = new Set([...page.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1])), missing = new Set(files.flatMap((f) => [...APP[f].matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]).filter((x) => !ids.has(x)))); assert.deepEqual([...missing], []);
  for (const f of ['phone.html', 'ears.html', 'screen.html', 'pair.html']) { const p = APP[f], own = new Set([...p.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1])); assert.deepEqual([...p.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]).filter((x) => !own.has(x)), [], f); for (const s of p.matchAll(/<script>([^]*?)<\/script>/g)) assert.doesNotThrow(() => new vm.Script(s[1]), f); }
});
test('look: every file of the page is served, and every served file exists', () => {
  const S = text('server.mjs'), asked = new Set([...ALL.matchAll(/(?:src|href)="\/app\/([\w.-]+)"/g)].map((m) => m[1])), files = fs.readdirSync(at('app')); for (const f of asked) { assert.ok(files.includes(f), `${f} is missing`); assert.ok(S.includes(f), `${f} is not served`); }
  for (const f of files.filter((x) => /\.(js|css)$/.test(x))) assert.ok(asked.has(f), `${f} is not used by any page`);
});
test('look: every way in the program leads somewhere', () => {
  const html = APP['index.html'], ctx = vm.runInNewContext(APP['app.js'].match(/const PLACES = [^]*?\n(?=const OLD|\/\/)/)?.[0].replace('const PLACES', 'var PLACES') + ';PLACES', {}); assert.ok(ctx, 'PLACES cannot be read');
  const P = Object.fromEntries((Array.isArray(ctx) ? ctx : Object.entries(ctx)).map((x) => [x[0] ?? x.id, x[1]])); const OLD = vm.runInNewContext('(' + APP['app.js'].match(/const OLD = (\{[^\n]*\});/)[1] + ')', {}); for (const place of ['before', 'live', 'after', 'system']) assert.ok(html.includes(`data-place="${place}"`), place);
  for (const m of ALL.matchAll(/data-go="([a-z]+)(?:\/([a-z]+))?"/g)) { const [a, b] = m[2] ? [m[1], m[2]] : (OLD[m[1]] || m[1]).split('/'); assert.ok(P[a], `${m[0]}: no such place`); if (b) assert.ok(new RegExp(`data-place="${a}"[^]*?data-view="${b}"`).test(html), `${m[0]}: no such view`); }
  for (const old of ['now', 'check', 'levels', 'tempo', 'rec', 'wires', 'deep', 'versions', 'devices', 'help', 'players', 'diary', 'changes', 'ask']) assert.ok(OLD[old] || P[old], `an old address “#${old}” opens nothing`);
});
test('look: nothing on the pages promises a control of the sound, and the musician and the hall only read', () => {
  for (const f of ['ears.html', 'screen.html']) assert.doesNotMatch(APP[f], /post\(|method:/, f); const posts = [...ALL.matchAll(/post\('(\/api\/[\w/]+)/g)].map((m) => m[1]);
  const OK = ['/api/ack', '/api/access/code', '/api/access/revoke', '/api/ask', '/api/comment', '/api/answer', '/api/frame', '/api/good', '/api/judge', '/api/norec', '/api/pair', '/api/preflight', '/api/solve', '/api/song', '/api/update', '/api/watch', '/api/whatif', '/api/wiring/mark', '/api/wiring/note', '/api/change', '/api/changes']; for (const p of new Set(posts)) assert.ok(OK.includes(p), `${p}: a new road out of the page. Is it only for the program itself?`);
});

// ---------- the square for the phone ----------
test('phone: the square is the one that was read back with the detector of the Mac', () => {
  const m = {}; new Function('module', APP['qr.js'])(m); const Q = m.exports.matrix, sum = (t) => { let h = 5381; for (const r of Q(t)) for (const b of r) h = (h * 33 + (b ? 1 : 0)) >>> 0; return h; }; // the sums were taken on 28.12.2026, after all ten sizes had been read back correctly
  assert.deepEqual(['a', 'http://192.168.20.130:8787/pair', 'http://imac.local:8787/pair#123456', 'z'.repeat(60), 's'.repeat(210)].map((t) => [Q(t).length, sum(t)]), QRSUMS); assert.throws(() => Q('x'.repeat(400)));
});
const QRSUMS = [[21,3881372909],[29,2410802380],[29,975278777],[33,209202333],[57,2059091179]];

// ---------- the small pages, really run ----------
// A page of a volunteer must never break silently. Each one is run here with a stand-in for the browser and with the true states of 22.12.
function runPage(file, state, { path: where = '/', get = {} } = {}) {
  const els = {}, el = (id) => (els[id] ??= { id, hidden: false, style: {}, dataset: {}, innerHTML: '', textContent: '', children: [], classList: { toggle() {}, add() {}, remove() {} }, contains: () => false, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() {} });
  for (const m of APP[file].matchAll(/\bid="([\w-]+)"/g)) el(m[1]); const ctx = { console, Date, Math, JSON, Set, Map, URLSearchParams, Promise, setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, scrollTo() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), navigator: { userAgent: 'x', platform: 'x', maxTouchPoints: 0 }, location: { search: '', hash: '', pathname: where }, history: { replaceState() {} }, localStorage: { getItem: () => null, setItem() {} }, EventSource: class { addEventListener() {} }, fetch: async (u) => ({ ok: true, status: 200, json: async () => get[u] }), document: { documentElement: { dataset: {}, classList: { toggle() {} } }, body: el('body'), activeElement: null, getElementById: (id) => { assert.ok(els[id], `${file}: there is no place for “${id}”`); return els[id]; }, querySelector: () => null, querySelectorAll: () => [], createElement: () => el('new'), addEventListener() {} } }; ctx.window = ctx.globalThis = ctx;
  vm.createContext(ctx); const parts = [...APP[file].matchAll(/<script(?: src="\/app\/([\w.-]+)")?>([^]*?)<\/script>/g)].map((m) => (m[1] ? APP[m[1]] : m[2])).join('\n;\n'); vm.runInContext(`${parts}\n;globalThis.__live = typeof Live === 'undefined' ? null : Live;`, ctx, { filename: file });
  if (state) for (const f of ctx.__live.subs) f(state); return els;
}
const A5 = (n, level = 'warn') => Array.from({ length: n }, (_, i) => ({ id: `a${i}`, level, title: `Something ${i + 1}`, where: 'here', steps: ['step one', 'step two'] })), stateOf = (x) => ({ v: '1', mode: 'live', at: Date.now(), watch: { off: null }, people: ['One', 'Other'], recording: false, mics: [{ n: 11, name: 'S1', fader: 70, mute: false }], systems: [{ id: 'sound', level: 'warn', headline: 'x', chain: [{ id: 'usb', title: 'USB', level: 'crit' }] }], role: 'view', ...x });
test('pages: the volunteer always sees what to do, also with many warnings, with none, and when nobody watches', () => {
  for (const n of [1, 3, 4, 9]) { const E = runPage('phone.html', stateOf({ alerts: A5(n) })); assert.equal(E.warn.hidden, false); assert.equal((E.warns.innerHTML.match(/<ol>/g) || []).length, Math.min(3, n), `${n} warnings`); assert.match(E.top.innerHTML, /Something needs attention/); if (n > 3) assert.match(E.warns.innerHTML, /And .* more/); }
  assert.match(runPage('phone.html', stateOf({ alerts: A5(2, 'crit') })).top.innerHTML, /There is a problem with the sound/); const none = runPage('phone.html', stateOf({ alerts: [], systems: [{ level: 'ok', headline: 'Nothing new', chain: [] }] })); assert.equal(none.warn.hidden, true); assert.match(none.top.innerHTML, /The sound is fine/);
  assert.match(runPage('phone.html', stateOf({ alerts: A5(1).map((a) => ({ ...a, seen: { at: Date.now(), by: 'Mac' } })) })).warns.innerHTML, /The technician knows/); assert.match(runPage('phone.html', stateOf({ alerts: [], watch: { off: { at: Date.now() } } })).top.innerHTML, /Watching is stopped/); assert.match(none.people.innerHTML, /One/);
  assert.doesNotThrow(() => runPage('phone.html', stateOf({ alerts: [], mics: [], systems: [] })));
});
test('pages: the hall screen says the first thing big, and never a thing that is accepted as normal', () => {
  const E = runPage('screen.html', stateOf({ alerts: A5(4) })); assert.match(E.head.innerHTML, /Something 1/); assert.equal((E.todo.innerHTML.match(/<li>/g) || []).length, 2); assert.match(E.path.innerHTML, /USB/); const S = stateOf({}); S.systems[0].alerts = [{ ...A5(1, 'crit')[0], verdict: 'normal' }]; S.systems[0].headline = 'Nothing new'; assert.match(runPage('screen.html', S).head.innerHTML, /Nothing new/); assert.match(runPage('screen.html', stateOf({ alerts: [], watch: { off: { at: Date.now() } } })).head.innerHTML, /stopped/);
});
test('pages: the musician finds the mix, the page to enter with a code opens', async () => {
  const ears = { list: [{ id: 'ear-1', who: 'Trial', fader: 60, mute: false, rows: [{ n: 7, name: 'Димитър', v: .5, mute: false }] }] }, E = runPage('ears.html', stateOf({ role: 'music', tempo: { state: 'steady', ms: 600 } }), { get: { '/api/ears': ears, '/api/help': { key: 1, rules: [{ title: 'Rule', steps: [/*=word*/'a'] }] } } }); await new Promise((r) => setTimeout(r, 20)); assert.match(E.who.innerHTML, /Trial/); assert.match(E.tempo.innerHTML, /100/); assert.match(E.rules.innerHTML, /Rule/); assert.doesNotThrow(() => runPage('pair.html', null));
});
test('link: a phone that slept opens the stream again by itself, does not load the page, and a removed one goes to the code', async () => {
  let now = 1e6, opened = 0, closed = 0, status = 200, tick; const on = {}, loc = { href: '/phone', hash: '', search: '', reload() { throw new Error('no reload'); } }, doc = { hidden: false, activeElement: null, documentElement: { dataset: {}, classList: { toggle() {} } }, querySelector: () => null, querySelectorAll: () => [], addEventListener: (k, f) => { on[k] = f; } };
  class ES { constructor() { opened++; ES.last = this; this.on = {}; } close() { closed++; } addEventListener(k, f) { this.on[k] = f; } }
  const ctx = vm.createContext({ console, JSON, Math, Set, URLSearchParams, Date: class extends Date { static now() { return now; } }, setInterval: (f) => { tick = f; }, setTimeout, addEventListener: (k, f) => { on[k] = f; }, localStorage: { getItem: () => null, setItem() {} }, EventSource: ES, fetch: async () => ({ status }), document: doc, location: loc }); vm.runInContext(APP['live.js'] + ';globalThis.L = Live;', ctx); const L = ctx.L; L.start(); assert.equal(opened, 1); ES.last.onmessage({ data: '{"v":"1"}' }); assert.equal(L.fresh, true);
  for (let i = 0; i < 5; i++) { now += 1000; tick(); } assert.equal(opened, 1); for (let i = 0; i < 3; i++) { now += 1000; tick(); } assert.equal(L.fresh, false); assert.equal(opened, 2); assert.equal(closed, 1); for (let i = 0; i < 60; i++) { now += 1000; tick(); } assert.ok(opened >= 4 && opened <= 7, `${opened} tries a minute`); doc.hidden = true; const n = opened; for (let i = 0; i < 90; i++) { now += 1000; tick(); } assert.equal(opened, n, 'asleep it does not try'); doc.hidden = false; on.visibilitychange(); assert.equal(opened, n + 1, 'awake it tries at once'); ES.last.on.beat({}); assert.equal(L.fresh, true); status = 401; now += 8000; tick(); now += 8000; tick(); await new Promise((r) => setTimeout(r, 5)); assert.equal(loc.href, '/pair');
});
test('headline: what a person called normal does not decide the first sentence', async () => {
  const { headline } = await import('./lib/sound.mjs'), up = { resting: false, mac: { streams: [], avbErrors: {}, devices: [] }, c32: { clock: 1 }, r24: { clock: 1 } }; assert.equal(headline([], up).headline, 'The path is whole as far as the crossover'); assert.match(headline([], up, 1).headline, /accepted as normal/); assert.equal(headline([], up, 1).level, 'ok'); assert.equal(headline(A5(1, 'crit'), up).level, 'crit');
  await serve(['--replay'], async (L) => { await send(L + '/api/frame', { i: 0 }); const g = async () => (await (await fetch(L + '/api/state')).json()).systems[0], a = (await g()).alerts.find((x) => x.level === 'crit'); if (!a) return; for (const x of (await g()).alerts.filter((y) => y.level === 'crit')) await send(L + '/api/judge', { id: x.id, verdict: 'normal' }); const s = await g(); assert.ok(s.alerts.some((x) => x.level === 'crit'), 'it stays in the list'); assert.notEqual(s.level, 'crit'); });
});

// ---------- the draft ----------
const rowsOf = (p) => p.cols.flatMap((c) => c.groups.flatMap((g) => g.rows)), cable = (p) => JSON.stringify([p.cols, p.links]);
test('draft: no change draws exactly the present picture, and the state itself is never touched', () => {
  const S = copy(), before = JSON.stringify(S), r = whatIf(S, []); assert.equal(cable(r.patch), cable(patchOf(S))); assert.equal(r.n, 0); whatIf(S, [{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }, { row: 'avb-3', what: 'from', to: 9 }, { row: 'sr-5', what: 'in', leg: 0, bus: 'none', to: 0 }]); assert.equal(JSON.stringify(S), before);
});
test('draft: each kind of change moves the same cable that the real change would move', () => {
  const S = copy(), try1 = (x) => { const r = whatIf(S, [x]); assert.ok(r.steps?.length === 1, JSON.stringify(x)); assert.equal(cable(r.patch), cable(patchOf(applyChanges(S, [x]))), JSON.stringify(x)); assert.ok(sayChange(S, applyChanges(S, [x]), x).text.length > 3); return r; };
  const changes = [{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }, { row: 'c32-7', what: 'spare', to: 12 }, { row: 'r24-5', what: 'in', src: 'avb', to: 9 }, { row: 'r24-4', what: 'send', to: 'analog' }, { row: 'avb-3', what: 'from', to: 8 }, { row: 'o32-6', what: 'from', to: 9 }, { row: 'u32-4', what: 'from', to: 2 }, { row: 'sr-3', what: 'in', leg: 0, bus: 'avb', to: 11 }, { row: 'sr-3', what: 'out', leg: 0, bus: 'usb', to: 40 }, { row: 'm24-1', what: 'in', left: 1, right: 2 }, { row: 'm24-1', what: 'in', own: true }];
  let moved = 0; for (const x of changes) if (cable(try1(x).patch) !== cable(patchOf(S))) moved++; assert.ok(moved >= 8, `only ${moved} of ${changes.length} changed the picture`);
});
test('draft: “everything over the network” is honest about the channels whose reserve is not ready', () => {
  const list = allToNetwork(seen.c32); assert.ok(list.length > 15); const r = whatIf(copy(), list); const bad = r.groups.find((g) => g.id === 'hall').lines.filter((l) => l.bad).length; assert.ok(bad > 0 && bad < list.length, `${bad} of ${list.length}`); assert.ok(r.groups.every((g) => g.title && Array.isArray(g.lines)));
  const lone = r.groups.flatMap((g) => g.lines).filter((l) => l.bad); assert.equal(lone.length, r.bad); for (const c of applyChanges(copy(), list).c32.channels.slice(0, 32)) assert.notEqual(c.src, 'usb');
});
test('draft: a wrong or foreign change is refused with words', () => {
  for (const x of [{ row: 'venu-1', what: 'in' }, { row: 'c32-99', what: 'in', src: 'avb', to: 1 }, { row: 'c32-7', what: 'in', src: 'avb', to: 999 }, { row: 'c32-7', what: 'fader', to: 1 }, { row: '__proto__', what: 'in' }]) assert.throws(() => applyChanges(copy(), [x]), /^Error: [^\n]{8,}/); assert.throws(() => applyChanges({}, [{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }]), /I have not seen/);
});

test('draft: each form opens on what is true now, so one careless press changes nothing', () => {
  const S = copy(), data = patchOf(S), src = APP['draft.js'], cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b)), ctx = { Patch: { data, cols: data.cols }, Draft: { list: [] }, esc: (x) => String(x ?? '') }; vm.runInNewContext(cut('const SRC_BG', '// ---- the panel at the side').replaceAll('const ', 'var '), ctx); let n = 0;
  for (const id of rowsOf(data).map((r) => r.id).filter((x) => /^(r24|c32|avb|sr|o32|ret|m24)-/.test(x))) for (const f of ctx.formsOf(id).matchAll(/data-what="(\w+)"([^]*?)<\/form>/g)) { if (f[1] === 'ear') continue; const el = Object.fromEntries([...f[2].matchAll(/<select name="(\w+)"[^>]*>([^]*?)<\/select>/g)].map((s) => [s[1], { value: (s[2].match(/value="([^"]*)" selected/) || s[2].match(/value="([^"]*)"/))[1] }])); if (Object.values(el).some((x) => x.value === '')) continue; const r = whatIf(S, [{ ...ctx.changeOf(id, { dataset: { what: f[1] }, elements: el }) }]); assert.ok(r.steps[0].same, `${id} ${f[1]}: ${r.steps[0].from} → ${r.steps[0].to}`); n++; }
  assert.ok(n > 150, `only ${n} forms`);
});

// ---------- roads, cards ----------
test('roads: when the console names nobody for its AVB inputs, it hears the other console number for number (seen on 27.12)', () => {
  const con = { hears: Array.from({ length: 8 }, () => ({ who: '' })) }; assert.deepEqual(hearsOf(con, 'r24').map((h) => h.send), [1, 2, 3, 4, 5, 6, 7, 8]); assert.deepEqual(heardOn(con, 'r24', 29), { who: 'r24', n: 29 }); assert.deepEqual(hearsOf({ hears: [{ who: 'mac', send: 1 }] }, 'r24'), [{ who: 'mac', send: 1 }]);
});
test('card: one channel told in one place, for every named channel', () => {
  const all = cards(seen); assert.ok(all.length > 30); for (const { id } of all) { const c = cardOf(seen, id); assert.ok(c.id === id || c.steps.some((x) => x.id === id), `${id} is not on its own card`); assert.ok(c.name); assert.ok(c.steps.length, id); assert.ok(Array.isArray(c.ears)); for (const x of c.stops) assert.ok(x.text && x.at && x.short, id); }
  assert.equal(cardOf(seen, 'c32-99'), null); assert.equal(cardOf(seen, 'x'), null); const n = seen.c32.channels.find((c) => c.name && !c.mute && mainBy(seen.c32)[c.n]).n, S = copy(); S.c32.channels[n - 1].mute = true; assert.match(cardOf(S, `c32-${n}`).stops[0].text, /mute/);
});

// ---------- history ----------
test('history: the whole state is kept with each arrangement, an old list-only one still compares', () => {
  const dir = tmp(), W = new WiringLog(dir), S = copy(), t = new Date('2026-12-28T10:00:00Z'); let id = null; for (let i = 0; i < 12 && !id; i++) id = W.record(wiringOf(S), new Date(+t + i * 60000), { seen: S })?.id || W.list()[0]?.id || null; assert.ok(id, 'recorded'); assert.equal(W.list()[0].whole, true); assert.equal(cable(patchOf(W.seen(id))), cable(patchOf(S)));
  const N = applyChanges(S, [{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }, { row: 'sr-3', what: 'in', leg: 0, bus: 'avb', to: 11 }]), d = differAll(allWires(S), allWires(N), N); assert.ok(d.length >= 2); assert.ok(d.every((x) => x.row && x.from !== x.to)); assert.equal(diffWiring({ a: 'undefined empty' }, { a: 'USB 1' })[0].from, 'empty');
  assert.equal(new WiringLog(dir).seen(id).c32.channels.length, S.c32.channels.length, 'survives a restart'); assert.equal(W.seen('../../x'), null); fs.rmSync(dir, { recursive: true });
});

// ---------- the day ----------
test('day: troubles, sermon, recording and events from the diary; a switched off system is not a trouble', () => {
  const dir = tmp(); fs.mkdirSync(path.join(dir, 'diary')); const L = ['09:00:00** Start: started', '09:10:00** Attention: The band is playing, but the group “DRMS” is muted. Kick', '09:11:00** Over: The band is playing, but the group “DRMS” is muted', '09:12:00** Attention: The band is playing, but the group “DRMS” is muted. Kick', '09:15:00** Over: The band is playing, but the group “DRMS” is muted', '10:00:00** Good to know: Sermon mode. Only one', '10:20:00** Not visible: Sermon mode', '10:30:00** Change: SL32: scene/project “5” was loaded (3 watched parameters)', '10:31:00** Change: 24R, S1: gain 1 → 2', '12:00:00** Attention: No connection to 24R. The console does not answer', '15:00:00** Over: No connection to 24R'];
  fs.writeFileSync(path.join(dir, 'diary', '2026-12-20.md'), '# day\n' + L.map((x) => `- **${x}`).join('\n')); assert.deepEqual(days(dir), ['2026-12-20']); assert.equal(linesOf(dir, '../x'), null); assert.equal(linesOf(dir, '2026-12-20').length, L.length);
  const d = dayOf(dir, '2026-12-20', null), T = d.spans.filter((s) => s.kind === 'trouble'); assert.equal(T.length, 1, 'the same trouble within two minutes is one'); assert.equal(T[0].flicks, 1); assert.equal(Math.round((d.spans.find((s) => s.kind === 'sermon').to - d.spans.find((s) => s.kind === 'sermon').from) / 60000), 20); assert.equal(d.spans.filter((s) => s.kind === 'off').length, 1); assert.equal(d.sum.changes, 2); assert.equal(d.busy.length, 2); assert.equal(d.marks.filter((m) => m.kind === 'scene').length, 1);
  const loud = [[d.from + 1, -10, null], [+new Date('2026-12-20T13:00:00'), null, -20]], s = quietOff(storyOf(linesOf(dir, '2026-12-20')), loud); assert.equal(s.spans.filter((x) => x.kind === 'off').length, 0, 'if something was heard, the lost connection is a trouble'); assert.equal(dayOf(dir, '2026-12-21', null), null); fs.rmSync(dir, { recursive: true });
});

// ---------- what the two audits of 28.12.2026 found: each finding has its test, with the sentence that a person reads ----------
const { attempt, diskBad } = await import('./lib/disk.mjs'), { Memory } = await import('./lib/memory.mjs'), { syncBuiltinESMExports } = await import('node:module');
const { stopsOf, withStops, brokenOf } = await import('./lib/card.mjs'), { assess, traceChannels } = await import('./lib/sound.mjs'), { preflight, roomOf } = await import('./lib/preflight.mjs'), { trial } = await import('./lib/version.mjs');
const opened = (S = copy()) => { for (const g of [...S.c32.sub, ...S.c32.aux]) { g.mute = false; g.fader = 70; } S.c32.main.mute = S.r24.main.mute = false; S.c32.main.fader = S.r24.main.fader = 70; return S; }, openCh = (S) => S.c32.channels.find((c) => c.name && c.src === 'usb' && !c.toMain && mainBy(S.c32)[c.n] && !traceChannels(S.c32, S.r24, S.sr)[c.n - 1].problem);
test('audit: where a channel stops, for every kind of a shut step', () => {
  const make = (f) => { const S = opened(), c = openCh(S); c.mute = false; c.fader = 70; f?.(S, c); return cardOf(S, `c32-${c.n}`).stops.map((x) => x.text); }; assert.deepEqual(make(), []);
  assert.deepEqual(make((S, c) => { c.mute = true; }), ['the channel is muted on the SL32']); assert.deepEqual(make((S, c) => { c.fader = 0; }), ['the fader on the SL32 is down']); assert.deepEqual(make((S) => { S.c32.main.mute = true; }), ['Main on the SL32 is muted']); assert.deepEqual(make((S) => { S.c32.main.fader = 0; }), ['the fader of Main on the SL32 is down']); assert.deepEqual(make((S) => { S.r24.main.mute = true; }), ['Main on the 24R is muted']); assert.deepEqual(make((S) => { S.r24.main.avbIn = [1, 2]; }), ['Main on the 24R does not take the SL32']);
  const g = make((S) => { for (const x of [...S.c32.sub, ...S.c32.aux.filter((a) => a.group)]) x.mute = true; }); assert.equal(g.length, 1); assert.match(g[0], /^the group(.+ is|s .+ are) muted$/); assert.doesNotMatch(g[0], /(\b[^,]+), \1/);
  const S = opened(), c = openCh(S), t = traceChannels(S.c32, S.r24, S.sr)[c.n - 1]; c.mute = false; c.fader = 70; const usb = stopsOf(S, c, t, { usb: true }); assert.deepEqual(usb.map((x) => [x.at, x.link]), [['usb', true]]); assert.ok(cardOf(S, `c32-${c.n}`, { usb: true }).steps.some((x) => x.k === 'usb')); assert.deepEqual(brokenOf([{ id: 'usb', level: 'crit' }, { id: 'avb', level: 'ok' }]), { avb: false, sr: false, usb: true });
});
test('audit: a channel that does not go to the hall is said without guessing that it was on purpose, and one copy that plays is enough', () => {
  const S = opened(), c = openCh(S); Object.assign(c, { toMain: false, subs: [], aux: [], mute: false, fader: 70 }); const x = cardOf(S, `c32-${c.n}`).stops.find((y) => y.at === 'main'); assert.equal(x.aside, true); assert.doesNotMatch(APP['card.js'], /On purpose/);
  const T = opened(), tr = traceChannels(T.c32, T.r24, T.sr), two = tr.filter((q) => q.stageCh && q.src === 'usb').find((q) => tr.filter((z) => z.stageCh === q.stageCh).length > 1); assert.ok(two, 'one channel of the 24R feeds two of the 32'); const both = tr.filter((z) => z.stageCh === two.stageCh); for (const z of both) Object.assign(T.c32.channels[z.n - 1], { mute: false, fader: 70 }); T.c32.channels[both[0].n - 1].mute = true; assert.equal(cardOf(T, `r24-${two.stageCh}`).stops.length, 0); T.c32.channels[both[1].n - 1].mute = true; assert.ok(cardOf(T, `r24-${two.stageCh}`).stops.length);
  const A = opened(), k = openCh(A); Object.assign(k, { src: 'avb', avb: 41, mute: false, fader: 70 }); A.r24.avbSend[41] = 40; assert.ok(!cardOf(A, `c32-${k.n}`).stops.some((y) => /sends nothing/.test(y.text)), 'a mix is a sound too'); A.r24.avbSend[41] = 0; assert.ok(cardOf(A, `c32-${k.n}`).stops.some((y) => /sends nothing there/.test(y.text)));
  assert.deepEqual(cardOf({ ...opened(), r24: null, sr: null }, `c32-${c.n}`).unknown, ['24R', 'SuperRack']); assert.equal(cardOf(S, 'c32-1.5'), null);
});
test('audit: the levels, the phone and the check say the same about a shut group; a level that is read is stronger than a broken cable', () => {
  const S = opened(); for (const x of [...S.c32.sub, ...S.c32.aux.filter((a) => a.group)]) x.mute = true; const T = withStops(traceChannels(S.c32, S.r24, S.sr), S, { usb: true }), ctx = vm.createContext({ addEventListener() {}, document: { documentElement: { dataset: {}, classList: { toggle() {} } }, addEventListener() {} }, localStorage: { getItem: () => null }, setInterval() {}, location: { search: '' }, URLSearchParams, matchMedia: () => ({ matches: false, addEventListener() {} }) });
  vm.runInContext(APP['live.js'] + '\n' + APP['onair.js'].match(/const rowStop = [^\n]+\nconst levelWord = [^\n]+/)[0] + ';globalThis.W = levelWord; globalThis.N = stopNow;', ctx); const g = T.find((t) => t.active && t.stops.some((x) => x.group)); assert.ok(g, 'in the frame some groups are muted'); const loud = { in: -12, silent: false, playing: true };
  assert.deepEqual([...ctx.W(g, loud, null)], ['shut', 'the group is muted']); assert.equal(ctx.N(g.stops, { silent: true }).at, 'usb'); assert.notEqual(ctx.N(g.stops, loud).at, 'usb'); assert.equal([...ctx.W({ ...g, stops: [] }, loud, null)][0], 'on'); assert.equal([...ctx.W(g, { ...loud, silent: true, playing: false }, loud)][1], 'not arriving');
  const A = assess({ ...S, mac: seen.mac }); A.trace = withStops(A.trace, S); const r = preflight(A, { mac: seen.mac }), row = r.items.find((i) => i.title === 'Muted groups'); assert.equal(row.state, 'look'); assert.equal(row.go, 'live/levels'); assert.match(row.detail, /open channels will not be heard/);
  assert.equal(roomOf({ freeGB: 1660 }, null, 32), 'about 100 hours with 32 tracks'); assert.equal(roomOf({ freeGB: 1660 }, { room: '3 days and 4 h', armed: 24 }), '3 days and 4 h by Studio One\'s own count');
  const P = runPage('phone.html', stateOf({ alerts: [], mics: [{ n: 11, name: 'S1', fader: 70, mute: false, stop: 'the group is muted' }] })); assert.match(P.lmics.innerHTML, /the group is muted/); assert.doesNotMatch(P.lmics.innerHTML, /open/);
});
test('audit: a problem says what it means for the hall, and does not ask what is already known', () => {
  const S = copy(), gone = (c32) => assess({ ...S, c32, mac: { ...seen.mac, devices: (seen.mac.devices || [{ name: 'SR3', rate: 48000 }]).filter((d) => d.name !== 'StudioLive 32') } }).alerts.find((a) => a.id === 'usb-missing'), a = gone(S.c32); assert.ok(a); assert.match(a.steps[0], /^The SL32 is on and answers/); assert.match(a.steps[1], /stops all sound: first switch off the amplifiers/); assert.match(a.hall, /^\d+ of \d+ open channels come through the Mac/); assert.ok(a.simple.length < 80);
  for (const n of [1, 2, 3]) { const F = R.frames[n], X = assess({ c32: load(F.c32, 'c32'), r24: load(F.r24, 'r24'), sr: R.superrack, mac: F.mac || {} }); for (const x of X.alerts) assert.ok(x.simple, `${x.id} has no short step for a volunteer`); }
  const top = (L) => runPage('phone.html', stateOf({ alerts: L })).top.innerHTML, k = A5(2).map((x) => ({ ...x, hall: 'Nothing is heard in the hall.' })); assert.match(top(k), /Nothing is heard .*\. Tell the technician/); assert.match(top([{ ...k[0], seen: { at: 1, by: 'x' } }, k[1]]), /The technician knows about the most important/); assert.doesNotMatch(top([{ ...k[0], seen: { at: 1, by: 'x' } }, k[1]]), /Tell the/);
  assert.match(runPage('phone.html', stateOf({ alerts: [], systems: [] })).top.innerHTML, /Waiting for the first data/);
});
test('audit: the draft names who is lost, who is heard twice, and the two sides of the Main', () => {
  const say = (list, S = copy()) => { const r = whatIf(S, list); return { ...r, all: r.groups.flatMap((g) => g.lines.map((l) => ({ g: g.id, ...l }))) }; }, r = say([{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }]), h = r.all.find((l) => l.g === 'hall');
  assert.equal(h.from, '“Dimitar” from input 7 on 24R, through rack 3'); assert.equal(h.to, '“Jordan” from input 14 on 24R'); assert.equal(h.bad, true); assert.match(h.note, /“Dimitar” will no longer be heard in the hall\. “Jordan” will be heard two times in the hall/); assert.deepEqual(r.lost, [{ name: '“Dimitar”', at: ['the hall'] }]); assert.deepEqual(r.twice, ['“Jordan”']); assert.match(r.all.find((l) => l.g === 'spare').to, /is already 3, and it is an input, not a backup/);
  const swap = say([{ row: 'm24-1', what: 'in', left: 11, right: 12 }]).all; assert.deepEqual(swap.map((l) => [l.from, l.to, l.note, !!l.bad]), [['left from AVB 12, right from AVB 11', 'left from AVB 11, right from AVB 12', 'left and right change places', false]]);
  const one = say([{ row: 'm24-1', what: 'in', left: 12, right: 40 }]).all; assert.equal(one.length, 1); assert.match(one[0].to, /^the right side will no longer take Main/); assert.match(say([{ row: 'm24-1', what: 'in', own: true }]).all[0].to, /there will be nothing from the SL32 in the speakers/);
  const E = copy(), ear = patchOf(E).ears[0], n = ear.from[0], off = say([{ row: `r24-${n}`, what: 'ear', ear: ear.n, on: false }]).all.find((l) => l.g === 'iem'); assert.match(off.from, /^hears /); assert.match(off.to, /^will not hear /); const moved = say([{ row: `r24-${n}`, what: 'in', src: 'avb', to: 0 }]); assert.ok(moved.all.some((l) => l.g === 'iem' && l.to === 'nothing' && l.bad)); assert.ok(moved.lost.some((x) => x.at.some((y) => y.startsWith('IEM of '))));
  const L = say([{ row: 'o32-6', what: 'from', to: 9 }, { row: 'r24-4', what: 'in', src: 'avb', to: 6 }, { row: 'avb-3', what: 'from', to: 4 }, { row: 'c32-9', what: 'in', src: 'avb', to: 3 }]); assert.ok(L.all.some((l) => l.g === 'loop' && l.who === 'The sound will come back into itself'), 'a circle is said');
});
const dayWith = (files, box = null, day = Object.keys(files).at(-1), now) => { const dir = tmp(); fs.mkdirSync(path.join(dir, 'diary')); for (const [d, L] of Object.entries(files)) fs.writeFileSync(path.join(dir, 'diary', `${d}.md`), L.map((x) => `- **${x}`).join('\n')); const v = dayOf(dir, day, box, now && { now }); fs.rmSync(dir, { recursive: true }); return v; };
const spansOf = (v, kind) => v.spans.filter((s) => s.kind === kind).map((s) => [time(s.from), time(s.to)]), time = (t) => new Date(t).toTimeString().slice(0, 8), boxOf = (rows) => ({ read: () => ({ rows }) }), T0 = (h, m = 0, d = '2026-12-20') => +new Date(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`), rowsFrom = (a, b, f) => { const L = []; for (let t = a; t <= b; t += 60000) { const r = f(t); if (r) L.push([t, ...r]); } return L; };
test('audit: the day counts only a real recording, and only as long as it went on', () => {
  const D = '2026-12-20', rec = (L, more) => { const v = dayWith({ [D]: L, ...more }); return [spansOf(v, 'rec'), Math.round(v.sum.rec / 60000)]; };
  assert.deepEqual(rec(['09:00:00** Start: s', '09:30:00** Recording: No recording today (Mac). I will not remind you', '12:50:00** Check: ok']), [[], 0]); assert.deepEqual(rec(['10:00:00** Recording: The recording started (Studio One said so): “x”, 24 of 24 tracks', '10:40:00** Attention: The recording stopped after 40 min. Free: 900 GB', '12:00:00** Check: ok']), [[['10:00:00', '10:40:00']], 40]);
  assert.deepEqual(rec(['10:00:00** Recording: Studio One is recording (24 files are growing)', '12:00:00** End: stopped', '18:00:00** Start: started', '18:10:00** Check: ok'])[1], 120); assert.deepEqual(rec(['10:00:00** Recording: Studio One is recording (24 files are growing)', '11:00:00** Watching: Stopped (Mac). x', '19:00:00** Watching: Started again (Mac) after 8 h.', '19:30:00** Check: ok'])[1], 60);
  const night = { '2026-12-31': ['22:00:00** Start: s', '23:00:00** Recording: The recording started (Studio One said so): “x”, 24 of 24 tracks', '23:30:00** Change: 24R, S1: gain 1 → 2'], '2027-01-01': ['00:50:00** Recording: The recording stopped (Studio One said so) after 1 h and 50 min', '01:00:00** Check: ok'] }; assert.equal(Math.round(dayWith(night, null, '2026-12-31', +new Date('2027-01-02T10:00:00')).sum.rec / 60000), 60); assert.equal(Math.round(dayWith(night, null, '2027-01-01', +new Date('2027-01-02T10:00:00')).sum.rec / 60000), 50);
});
test('audit: a trouble closes also when its title has changed, has a dot in a name, or has a twin; it goes on through a new version', () => {
  const D = '2026-12-20', tr = (L) => spansOf(dayWith({ [D]: [...L, '12:00:00** Check: ok'] }), 'trouble');
  assert.deepEqual(tr(['09:00:00** Attention: 2 of 3 AVB streams reach the Mac. x', '09:01:00** Over: 0 of 3 AVB streams reach the Mac']), [['09:00:00', '09:01:00']]); assert.deepEqual(tr(['09:00:00** Attention: The track “Соня К. AVB” is silent, but the sound plays. x', '09:01:00** Over: The track “Соня К. AVB” is silent, but the sound plays']), [['09:00:00', '09:01:00']]);
  assert.deepEqual(tr(['09:00:00** Attention: Somebody speaks into a muted microphone: Keys. a', '09:00:00** Attention: Somebody speaks into a muted microphone: Keys. b', '09:00:30** Over: Somebody speaks into a muted microphone: Keys', '09:00:40** Over: Somebody speaks into a muted microphone: Keys']), [['09:00:00', '09:00:40']]);
  assert.deepEqual(tr(['09:00:00** Attention: The effect is muted. x', '09:05:00** New version: loading', '09:05:01** Start: started', '11:00:00** Over: The effect is muted']), [['09:00:00', '11:00:00']]); assert.deepEqual(tr(['09:00:00** Attention: The effect is muted. x', '09:05:00** End: stopped', '10:00:00** Start: started']), [['09:00:00', '09:05:00']]); assert.equal(titleOf('Something “A. B” happened. Why'), 'Something “A. B” happened');
});
test('audit: a lost console during a loud service is a trouble, a switched off one is not, and what was not recorded is not “quiet”', () => {
  const D = '2026-12-20', L = ['09:00:00** Start: s', '10:30:00** Attention: No connection to 24R. x', '10:45:00** Over: No connection to 24R', '12:00:00** Check: ok'], other = rowsFrom(T0(9), T0(12), (t) => (t >= T0(10, 30) && t <= T0(10, 45) ? ['no data', -18] : [-20, -18]));
  const v = dayWith({ [D]: L }, boxOf(other)); assert.deepEqual(spansOf(v, 'trouble'), [['10:30:00', '10:45:00']]); assert.equal(spansOf(v, 'off').length, 0); assert.equal(v.holes.length, 0); const both = dayWith({ [D]: L }, boxOf(rowsFrom(T0(9), T0(12), (t) => (t >= T0(10, 30) && t <= T0(10, 45) ? null : [-20, -18])))); assert.equal(both.sum.trouble, 1, 'both lost in the middle of the music'); assert.equal(both.holes.length, 1);
  const quiet = dayWith({ [D]: L }, boxOf(rowsFrom(T0(9), T0(12), (t) => (t >= T0(10, 10) && t <= T0(10, 45) ? null : [null, null])))); assert.equal(quiet.sum.trouble, 0); assert.equal(spansOf(quiet, 'off').length, 1);
  const slept = dayWith({ [D]: ['02:00:00** Attention: SL32 has no stable AVB clock. x', '19:44:00** Over: SL32 has no stable AVB clock', '20:00:00** Check: ok'] }, boxOf(rowsFrom(T0(2), T0(2, 5), () => [null, null]))); assert.deepEqual(spansOf(slept, 'trouble')[0], ['02:00:00', '02:05:00']);
  const night = dayWith({ [D]: ['01:00:00** Good to know: Sermon mode. x', '08:00:00** Over: Sermon mode', '11:00:00** Good to know: Sermon mode. x', '11:30:00** Over: Sermon mode'] }, boxOf(rowsFrom(T0(1), T0(12), (t) => (t > T0(11, 5) && t < T0(11, 25) ? [-20, null] : [null, null])))); assert.deepEqual(spansOf(night, 'sermon'), [['11:06:00', '11:24:00']]);
});
test('audit: the history has one “first”, and a song that comes and goes makes no new line', () => {
  const dir = tmp(), W = new WiringLog(dir), S = copy(), song = { name: /*=word*/'x', ins: [{ n: 1, name: 'A', ports: [{ leg: 'M', avb: 1 }] }], outs: [], tracks: [] }, put = (x, m) => W.record(wiringOf(x), new Date(Date.UTC(2026, 11, 28, 10, m)), { seen: x }); assert.equal(put(S, 0).first, true); assert.equal(put({ ...S, song }, 1), null); assert.equal(put(S, 2), null); assert.equal(put({ ...S, song }, 3), null); assert.equal(W.list().length, 1); assert.equal(W.seen(W.list()[0].id).song.name, /*=word*/'x', 'the song is added to the same record');
  const N = applyChanges(S, [{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }]), x = put(N, 4); assert.ok(x.changes > 0); assert.equal(x.first, undefined); fs.rmSync(dir, { recursive: true });
});
test('audit: a version whose pages are still being copied does not pass', async () => { const d = tmp(); for (const s of ['lib', 'ui', 'app']) fs.mkdirSync(path.join(d, s)); fs.writeFileSync(path.join(d, 'app/app.js'), '1'); fs.writeFileSync(path.join(d, 'ui/pages.js'), '// sign: 0123456789ab\n'); assert.match(await trial(d, 3000), /still being copied or are not complete/); fs.rmSync(d, { recursive: true }); });
test('audit: calling something urgent normal asks once more, and can be taken back', () => {
  const src = APP['after.js'], ctx = vm.createContext({ esc: String, mark: () => '' }); vm.runInContext(src.match(/let judging = null; const judgeHtml = [^\n]+/)[0] + ';globalThis.J = judgeHtml; globalThis.set = (x) => { judging = x; };', ctx); const a = { id: 'usb-missing', level: 'crit' }; assert.doesNotMatch(ctx.J(a), /data-sure/); ctx.set('usb-missing'); assert.match(ctx.J(a), /Yes, it is normal/); assert.match(ctx.J(a), /will not warn/); assert.match(ctx.J({ ...a, verdict: 'normal' }), /Bring the warning back/); assert.match(src, /j === 'normal' && !sure && now\?\.level === 'crit'/);
});
test('audit: a page of our notes is shown without letting its text become a page', () => { const ctx = vm.createContext({ esc: (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), getJson() {}, setHtml() {}, NOTE: {} }); vm.runInContext(APP['note.js'] + ';globalThis.H = noteHtml;', ctx); const h = ctx.H('# T\n\n## Steps\n1. **one** <img src=x onerror=1>\n2. two\n   more\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[x](javascript:1)'); assert.match(h, /<ol><li><b>one<\/b> &lt;img/); assert.match(h, /<li>two more<\/li>/); assert.match(h, /<table><tr><th>a<\/th>/); assert.doesNotMatch(h, /<img|href="javascript/); });

test('audit: a full disk does not stop the program: the lines wait, the program says so, and everything is written later', () => {
  const dir = tmp(), M = new Memory(dir), was = fs.appendFileSync, put = fs.writeFileSync, err = console.error; console.error = () => {}; const full = () => { throw Object.assign(new Error('x'), { code: 'ENOSPC' }); };
  try { fs.appendFileSync = full; fs.writeFileSync = full; syncBuiltinESMExports(); M.note('Check', 'first'); assert.doesNotThrow(() => M.flush()); assert.doesNotThrow(() => M.ask('q1', 'Question?')); M.note('Check', 'second'); M.flush(); const bad = diskBad(); assert.equal(bad.code, 'ENOSPC');
    const a = assess({ ...copy(), mac: seen.mac, unwritten: bad }).alerts.find((x) => x.id === 'disk-write'); assert.match(a.title, /I cannot write the diary/); assert.ok(a.simple);
  } finally { fs.appendFileSync = was; fs.writeFileSync = put; syncBuiltinESMExports(); console.error = err; }
  M.flush(); assert.equal(diskBad(), null); const text = fs.readdirSync(path.join(dir, 'diary')).map((x) => fs.readFileSync(path.join(dir, 'diary', x), 'utf8')).join(''); assert.ok(text.indexOf('first') > 0 && text.indexOf('second') > text.indexOf('first')); assert.equal(text.match(/first/g).length, 1); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'questions.json'), 'utf8'))[0].id, 'q1');
  assert.throws(() => attempt('x', () => { null.y; }), TypeError, 'a mistake in the program is not hidden'); M.close(); fs.rmSync(dir, { recursive: true });
});
test('audit: a channel is found by what people call it, and a broken road is drawn broken in all three pictures', () => {
  const src = APP['patch.js'], ctx = vm.createContext({}); vm.runInContext(src.match(/[^\n]*\bABC = [^\n]+/)[0] + '\n' + src.match(/const CALLED[^]*?const plainName = [^\n]+/)[0] + ';globalThis.C = callName; globalThis.P = plainName;', ctx); for (const [q, name] of [['pastor', 'Preacher S2'], ['piano', 'Keys'], ['keyboard', 'Keys'], ['guitar', 'Acc GTR'], ['crowd', 'Audience'], ['Димитър', 'Dimitar'], ['drum', 'Drums']]) assert.ok(` ${ctx.P(name)}`.includes(` ${ctx.C(q)}`), q);
  assert.match(src, /deadRoad\(l\) \? 'dead'/); assert.match(APP['plan.js'], /this\.dead\(l\) \? 'dead'/); assert.match(APP['system.js'], /\? 'dead' : ''/); assert.match(fs.readFileSync(at('app/cables.css'), 'utf8'), /\.pb-cable\.dead[^]*\.pl-line\.dead[^]*\.wires \.w\.dead/);
});

test('audit: the form of the draft says “in the draft” for everything that the draft has changed, also for the reserve that lives in the same number', () => {
  const src = APP['draft.js'].match(/inDraft = \(id, what\) => ([^\n]+?), nowSay = /)[1], ask = (list) => new Function('Draft', 'id', 'what', `return ${src}`).bind(null, { list }); const avb = ask([{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }]), usb = ask([{ row: 'c32-7', what: 'in', src: 'usb', to: 3 }]);
  assert.equal(avb('c32-7', 'in'), true); assert.equal(avb('c32-7', 'spare'), true, 'the AVB number is the input and the reserve at once'); assert.equal(usb('c32-7', 'spare'), false); assert.equal(avb('c32-8', 'spare'), false); assert.match(APP['card.js'], /muted<\/em>' : ''\} \$\{v \?/, 'a word must not stick to the one before it');
});

// ---------- the server ----------
async function serve(more, run) {
  const dir = tmp(), port = 20000 + Math.floor(Math.random() * 8000), p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', at('server.mjs'), ...more, '--port', String(port), '--data', dir, '--access', path.join(dir, 'access.json')], { stdio: ['ignore', 'pipe', 'inherit'] });
  try { await new Promise((ok, no) => { p.stdout.once('data', ok); p.once('exit', () => no(new Error('server ended'))); }); await new Promise((r) => setTimeout(r, 400)); return await run(`http://localhost:${port}`, port, dir); } finally { p.kill('SIGTERM'); await new Promise((r) => { p.once('exit', r); setTimeout(r, 3000); }); fs.rmSync(dir, { recursive: true, force: true }); }
}
const send = (u, b, h = {}) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
test('web: everything the old program answered, the new one answers in the same shape', async () => {
  await serve(['--replay'], async (L) => { const was = golden('api'), is = await askAll(L); assert.deepEqual(is.pages, was.pages); for (const k of ['gets', 'posts']) for (const u of Object.keys(was[k])) { assert.equal(is[k][u].status, was[k][u].status, u); assert.deepEqual(lost(was[k][u].shape, is[k][u].shape).filter((x) => fs.existsSync(path.join(import.meta.dirname, '../manuals')) || !/\.(bg|kb): missing$/.test(x)), [], u); } });
});
test('web: the new roads: card, day, draft, was, seen by, good with a word, help for the musician, the old look', async () => {
  await serve(['--replay'], async (L) => {
    const j = async (u) => { const r = await fetch(L + u); return [r.status, await r.json()]; }; await send(L + '/api/frame', { i: 3 });
    for (const f of fs.readdirSync(at('app')).filter((x) => /\.(js|css)$/.test(x))) { const r = await fetch(`${L}/app/${f}`); assert.equal(r.status, 200, f); assert.match(r.headers.get('content-type'), f.endsWith('css') ? /css/ : /javascript/); } assert.equal((await fetch(L + '/app/..%2fserver.mjs')).status, 404); assert.equal((await fetch(L + '/old')).status, 200);
    assert.equal((await j('/api/card?id=c32-7'))[1].id, 'c32-7'); assert.equal((await j('/api/card?id=zz'))[0], 404); const nt = await j('/api/note?f=knowledge/emergency-no-sound.md'); const ours = fs.existsSync(path.join(import.meta.dirname, '../knowledge/emergency-no-sound.md')); assert.equal(nt[0], ours ? 200 : 404); for (const b of ['null', '[]', '7', 'x']) { const r = await fetch(L + '/api/ack', { method: 'POST', headers: { 'content-type': 'application/json', origin: L }, body: b }); assert.equal(r.status, 400, b); assert.match((await r.json()).error, /did not understand/); } if (ours) assert.ok(nt[1].text.length > 200); for (const f of ['../x', 'journal.md', 'SKILL.md', '/etc/hosts']) assert.equal((await j('/api/note?f=' + encodeURIComponent(f)))[0], 404, f); const D = (await j('/api/days'))[1], list = Array.isArray(D) ? D : D.days; assert.ok(Array.isArray(list)); assert.equal((await j('/api/day?d=..%2f..%2fx'))[0], 404);
    const w = await (await send(L + '/api/whatif', { changes: [{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }] })).json(); assert.equal(w.steps.length, 1); assert.ok(w.patch.cols); const net = await (await send(L + '/api/whatif', { preset: 'net' })).json(); assert.ok(net.changes.length > 15); const bad = await send(L + '/api/whatif', { changes: [{ row: 'q', what: 'z' }] }); assert.ok(bad.status >= 400 || (await bad.json()).error);
    await send(L + '/api/frame', { i: 0 }); const s0 = (await j('/api/state'))[1], a = s0.systems[0].alerts.find((x) => /crit|warn/.test(x.level)); assert.ok(a); assert.equal((await send(L + '/api/ack', { id: a.id })).status, 200); const s1 = (await j('/api/state'))[1]; assert.ok(s1.systems[0].alerts.find((x) => x.id === a.id).seen?.at); assert.equal((await send(L + '/api/ack', { id: 'no such thing' })).status, 404); assert.ok(Array.isArray(s1.people) && s1.people.length > 3);
    await send(L + '/api/frame', { i: 3 }); assert.equal((await send(L + '/api/good', { note: 'Trial with a word' })).status, 200); assert.ok((await j('/api/state'))[1].diary.some((x) => /Trial with a word/.test(x.text))); const h = (await j('/api/help'))[1]; assert.ok(h.rules.length > 3); assert.ok(h.rules.every((r) => r.title && r.steps));
    const guide = (await j('/api/guide'))[1]; assert.ok(guide.rules.length > h.rules.length);
  });
});
test('web: three modes, each with its own page and no more than it needs', { skip: !lanAddresses().length }, async () => {
  await serve(['--replay', '--lan'], async (L, port) => {
    const F = `http://${lanAddresses()[0].address}:${port}`, get = (u, cookie) => fetch(F + u, { redirect: 'manual', headers: cookie ? { cookie } : {} }), join = async (role) => { const c = await (await send(L + '/api/access/code', { role })).json(), r = await send(F + '/api/pair', { code: c.code, name: role }, { origin: F }); return r.headers.get('set-cookie').split(';')[0]; };
    assert.deepEqual([ROLES.view, ROLES.music, ROLES.team], ['volunteer', 'musician', 'technician']); for (const u of ['/pair', '/app/base.css', '/app/live.js', '/app.webmanifest', '/icon-180.png']) assert.equal((await get(u)).status, 200, `${u} is needed before the code`); for (const u of ['/', '/app/app.js', '/api/card?id=c32-7', '/api/days', '/old']) assert.notEqual((await get(u)).status, 200, u);
    await send(L + '/api/frame', { i: 3 }); const view = await join('view'), music = await join('music'), team = await join('team'); for (const [c, page] of [[view, '/phone'], [music, '/ears']]) { assert.equal((await get('/', c)).headers.get('location'), page); assert.equal((await get(page, c)).status, 200); for (const u of ['/api/card?id=c32-7', '/api/was?id=x', '/api/days', '/api/day?d=2026-12-27', '/app/app.js', '/old', '/api/patch', '/api/note?f=findings.md']) assert.equal((await get(u, c)).status, 403, `${page} ${u}`); for (const [u, b] of [['/api/whatif', { changes: [] }], ['/api/ack', { id: 'x' }], ['/api/good', {}]]) assert.equal((await send(F + u, b, { cookie: c, origin: F })).status, 403, u); }
    assert.equal((await get('/api/help', music)).status, 200); assert.equal((await get('/api/help', view)).status, 403); assert.equal((await get('/', team)).status, 200); assert.equal((await get('/api/card?id=c32-7', team)).status, 200); assert.equal((await send(F + '/api/access/code', { role: 'view' }, { cookie: team, origin: F })).status, 403);
    assert.match((await get('/phone', view)).headers.get('set-cookie'), /^nb=.{43}; .*HttpOnly; SameSite=Strict; Max-Age=15552000/, 'a phone that is used is not asked again'); assert.equal((await get('/pair')).headers.get('set-cookie'), null);
    const v = await (await get('/api/state', view)).json(); assert.ok(v.people.length); assert.ok(Array.isArray(v.alerts)); for (const a of v.alerts) assert.ok((a.steps || []).length <= 2); for (const k of ['trace', 'diary', 'issues', 'ears', 'devices']) assert.equal(v[k] ?? v.systems[0][k], undefined, k);
  });
});
test('version: a change in app/ makes a new version also for the program that runs now', () => {
  const d = tmp(); for (const s of ['lib', 'ui', 'app']) fs.mkdirSync(path.join(d, s)); fs.writeFileSync(path.join(d, 'server.mjs'), '1'); fs.writeFileSync(path.join(d, 'ui/index.html'), '1'); const a = stamp(d).v; fs.writeFileSync(path.join(d, 'ui/pages.js'), '// sign'); assert.notEqual(stamp(d).v, a); fs.rmSync(d, { recursive: true }); assert.match(text('tools/release.mjs'), /appHash/);
});
// ---------- the demo ----------
// On 2026-12-29 the first demo wrote its invented consoles among the real last-seen state. So: an empty home folder has to stay empty.
test('demo: an invented church in its own folder, nothing is written or read in the real places', async () => {
  const home = tmp(), work = tmp(), port = 28100 + Math.floor(Math.random() * 1500), p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', at('server.mjs'), '--demo', '--port', String(port)], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, HOME: home, TMPDIR: work } });
  const get = async (u) => (await fetch(`http://127.0.0.1:${port}${u}`)).json(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let s = null; for (let i = 0; i < 60 && !(s?.daw?.recording && s.consoles?.c32); i++) { await wait(250); try { s = await get('/api/state'); } catch {} }
    assert.equal(s?.daw?.song, 'Demo service'); assert.ok(s.consoles.c32 && s.consoles.r24, 'both consoles are there'); assert.ok(!s.systems[0].alerts.some((a) => a.level === 'crit'), 'the demo begins without anything urgent');
    const r = await get('/api/recordings'); assert.deepEqual(r.places, [], 'no real recordings are listed');
  } finally { p.kill(); await new Promise((r) => p.once('exit', r)); }
  assert.deepEqual(fs.readdirSync(home), []); const own = fs.readdirSync(work); assert.equal(own.length, 1); assert.match(own[0], /^audio-demo-/); for (const d of [home, work]) fs.rmSync(d, { recursive: true });
});
// ---------- the languages ----------
test('language: every text has its translation, none is left over, and the copy is whole', { skip: !fs.existsSync(path.join(import.meta.dirname, 'lang/bg.json')) }, () => {
  assert.deepEqual(check('bg'), { left: [], bare: [], holes: [] });
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-')), to = build('bg', path.join(d, 'copy')), html = fs.readFileSync(path.join(to, 'app/index.html'), 'utf8'); assert.match(html, /<html lang="bg">/); assert.throws(() => build('bg', to), /not empty/);
  for (const f of fs.readdirSync(path.join(to, 'app')).filter((x) => x.endsWith('.js'))) { const t = fs.readFileSync(path.join(to, 'app', f), 'utf8'); assert.doesNotThrow(() => new vm.Script(t), f); assert.doesNotMatch(t, /\/\*=[\w-]+\*\/'/, `${f}: a note stays in the copy`); }
  assert.equal(translate('x.js', "a('one', /*=many*/'one', `${n} of ${m}`)", { 'x.js': { one: 'едно', 'one#many': 'едни', '{0} of {1}': 'от {1}: {0}' } }), "a('едно', 'едни', `от ${m}: ${n}`)"); fs.rmSync(d, { recursive: true });
});
