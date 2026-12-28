// test-new.mjs: what the look of 28.12.2026 and its engine must keep. Nothing real is touched, no network besides this Mac.
//   node --test test-new.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import vm from 'node:vm'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { flatten, dropPrivate, consoleModel } from './lib/state.mjs'; import { patchOf, mainBy } from './lib/patch.mjs'; import { whatIf, applyChanges, allToNetwork, sayChange } from './lib/whatif.mjs'; import { hearsOf, heardOn, loopsOf } from './lib/loops.mjs'; import { cardOf, cards } from './lib/card.mjs';
import { days, linesOf, storyOf, quietOff, dayOf } from './lib/day.mjs'; import { WiringLog, wiringOf, allWires, differAll, diffWiring } from './lib/wiring.mjs'; import { stamp } from './lib/version.mjs'; import { lanAddresses, ROLES } from './lib/access.mjs';
import { inventory, sources } from './tools/ui-inventory.mjs'; import { askAll, lost } from './tools/api-shape.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), at = (...p) => path.join(HERE, ...p), text = (f) => fs.readFileSync(at(f), 'utf8'), golden = (f) => JSON.parse(text(`golden/${f}.json`));
const R = JSON.parse(text('replay/incident-2026-12-22.json')), load = (f, id) => f && consoleModel(dropPrivate(flatten(JSON.parse(fs.readFileSync(at('../snapshots', f), 'utf8')).state.internal)), id);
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
const REWORDED = {
  'Всичко работеше': 'Тогава всичко работеше', 'Дай му код': 'Избери какъв ще е телефонът', 'Доброволецът вижда само състоянието. Екипът вижда всичко и може да отговаря на въпроси. Никой не може да променя звука оттук.': 'Никой не може да променя звука оттук', 'Записват се всяка секунда от': 'Записват се от', 'Звукът не се променя.': 'Звукът не се променя',
  'История на връзките': 'Записани подредби', 'Канал на 32-ката': 'Натисни канал в картината или го избери', 'Клавиши 1 до 5 сменят мястото, а / отваря търсенето.': 'отваря търсенето', 'Код за екипа': 'Код за техник', 'Намери: Димитър, 7': 'Намери: вокал, 7', 'Нива на сигнала': 'Нива', 'Няма връзка. Бутоните са заключени.': 'Няма връзка с Мака', 'Няма връзка. Това на екрана може да е старо, бутоните са заключени.': 'Това на екрана може да е старо',
  'Няма разлика.': 'Няма разлика със сега', 'Отвори в браузъра': 'Насочи камерата към квадрата, или отвори', 'Повикай човек от звука. Той вижда къде е.': 'Кажи на техника', 'Последно в дневника': 'Целият дневник', 'Проверка преди служба': 'Готови ли сме', 'Пътят е цял до кросоувъра': 'Проверен е пътят до кросоувъра', 'Пътят на звука сега. Отваря „Служба“.': 'Пътят на звука от микрофона до колоните',
  'Само сметка. Нищо не се изпраща към устройствата.': 'Нищо не се изпраща към пултовете', 'Сметнато с последното познато състояние на': 'Само сметка върху', 'Списъкът идва с бутона „Нова версия“.': 'идват с бутона „Нова версия“', 'Сравни със сега': 'Няма разлика със сега', 'Сравнява с последното „Сега всичко работи“ от „Проверка“.': 'Сравнява с последното „Сега всичко работи“', 'Стълбчетата са до 0': 'До 0 dB, приблизително', 'Това го вижда само човек': 'Тези неща не ги виждам',
  'Тъч: изкл.': 'Едри бутони за тъч', 'Устройства': 'Допуснати устройства', 'Чернова: какво би станало, ако…': 'Какво би станало, ако смениш нещо', 'Чете състоянието и казва какво вижда. Не пипа нищо.': 'Само чета, нищо не променям', 'Човекът при Мака отваря „Устройства“ и ти дава шест цифри.': 'ти дава шест цифри', 'Ще се промени звукът в': 'Какво ще се промени', 'да взима от': 'Откъде взима', 'разлики спрямо предишната': 'разлики спрямо предишната', 'ч., само като числа.': 'само като числа', '„Само заетите“': 'Само заетите', 'Записаните нива се виждат само с достъп „екип“.': 'Записаните нива се виждат само с режим Техник',
};
test('look: every place, action, address and remembered choice of the old look is in the new one', () => {
  const was = golden('ui'), is = inventory(at('app'));
  for (const k of ['ids', 'acts', 'routes', 'prefs']) { const have = new Set(is[k]), M = MOVED[k] || {}; for (const x of was[k]) if (!have.has(x)) { assert.ok(x in M, `${k}: „${x}“ is gone and nobody says where`); if (M[x]) assert.ok(have.has(M[x]) || ALL.includes(`data-${M[x]}`) || ALL.includes(M[x]), `${k}: „${x}“ should now be „${M[x]}“, but that does not exist`); } }
});
test('look: every sentence of the old look is still said, or said in other words', () => {
  const code = /^\(|px|\/\.$|^няма сигнал/, gone = golden('ui').texts.filter((t) => !code.test(t) && !ALL.includes(t));
  for (const t of gone) { const now = REWORDED[t]; assert.ok(now, `lost: „${t}“`); assert.ok(ALL.includes(now) || /разлики спрямо/.test(now) && /спрямо предишната/.test(ALL), `„${t}“ should now be „${now}“, but nobody says it`); }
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
  const html = APP['index.html'], ctx = vm.runInNewContext(APP['app.js'].match(/const PLACES = [^]*?\n(?=const OLD|\/\/)/)?.[0].replace('const PLACES', 'var PLACES') + ';PLACES', {}); assert.ok(ctx, 'PLACES can not be read');
  const P = Object.fromEntries((Array.isArray(ctx) ? ctx : Object.entries(ctx)).map((x) => [x[0] ?? x.id, x[1]])); const OLD = vm.runInNewContext('(' + APP['app.js'].match(/const OLD = (\{[^\n]*\});/)[1] + ')', {}); for (const place of ['before', 'live', 'after', 'system']) assert.ok(html.includes(`data-place="${place}"`), place);
  for (const m of ALL.matchAll(/data-go="([a-z]+)(?:\/([a-z]+))?"/g)) { const [a, b] = m[2] ? [m[1], m[2]] : (OLD[m[1]] || m[1]).split('/'); assert.ok(P[a], `${m[0]}: no such place`); if (b) assert.ok(new RegExp(`data-place="${a}"[^]*?data-view="${b}"`).test(html), `${m[0]}: no such view`); }
  for (const old of ['now', 'check', 'levels', 'tempo', 'rec', 'wires', 'deep', 'versions', 'devices', 'help', 'players', 'diary', 'changes', 'ask']) assert.ok(OLD[old] || P[old], `an old address „#${old}“ opens nothing`);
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
const QRSUMS = [[21,3881372909],[29,2065205570],[29,975278777],[33,209202333],[57,2059091179]];

// ---------- the small pages, really run ----------
// A page of a volunteer must never break silently. Each one is run here with a stand-in for the browser and with the true states of 22.12.
function runPage(file, state, { path: where = '/', get = {} } = {}) {
  const els = {}, el = (id) => (els[id] ??= { id, hidden: false, style: {}, dataset: {}, innerHTML: '', textContent: '', children: [], classList: { toggle() {}, add() {}, remove() {} }, contains: () => false, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() {} });
  for (const m of APP[file].matchAll(/\bid="([\w-]+)"/g)) el(m[1]); const ctx = { console, Date, Math, JSON, Set, Map, URLSearchParams, Promise, setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, scrollTo() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), navigator: { userAgent: 'x', platform: 'x', maxTouchPoints: 0 }, location: { search: '', hash: '', pathname: where }, history: { replaceState() {} }, localStorage: { getItem: () => null, setItem() {} }, EventSource: class { addEventListener() {} }, fetch: async (u) => ({ ok: true, status: 200, json: async () => get[u] }), document: { documentElement: { dataset: {}, classList: { toggle() {} } }, body: el('body'), activeElement: null, getElementById: (id) => { assert.ok(els[id], `${file}: няма място „${id}“`); return els[id]; }, querySelector: () => null, querySelectorAll: () => [], createElement: () => el('new'), addEventListener() {} } }; ctx.window = ctx.globalThis = ctx;
  vm.createContext(ctx); const parts = [...APP[file].matchAll(/<script(?: src="\/app\/([\w.-]+)")?>([^]*?)<\/script>/g)].map((m) => (m[1] ? APP[m[1]] : m[2])).join('\n;\n'); vm.runInContext(`${parts}\n;globalThis.__live = typeof Live === 'undefined' ? null : Live;`, ctx, { filename: file });
  if (state) for (const f of ctx.__live.subs) f(state); return els;
}
const A5 = (n, level = 'warn') => Array.from({ length: n }, (_, i) => ({ id: `a${i}`, level, title: `Нещо ${i + 1}`, where: 'тук', steps: ['първо', 'второ'] })), stateOf = (x) => ({ v: '1', mode: 'live', at: Date.now(), watch: { off: null }, people: ['Едно', 'Друго'], recording: false, mics: [{ n: 11, name: 'S1', fader: 70, mute: false }], systems: [{ id: 'sound', level: 'warn', headline: 'x', chain: [{ id: 'usb', title: 'USB', level: 'crit' }] }], role: 'view', ...x });
test('pages: the volunteer always sees what to do, also with many warnings, with none, and when nobody watches', () => {
  for (const n of [1, 3, 4, 9]) { const E = runPage('phone.html', stateOf({ alerts: A5(n) })); assert.equal(E.warn.hidden, false); assert.equal((E.warns.innerHTML.match(/<ol>/g) || []).length, Math.min(3, n), `${n} warnings`); assert.match(E.top.innerHTML, /Нещо иска внимание/); if (n > 3) assert.match(E.warns.innerHTML, /И още/); }
  assert.match(runPage('phone.html', stateOf({ alerts: A5(2, 'crit') })).top.innerHTML, /Има проблем със звука/); const none = runPage('phone.html', stateOf({ alerts: [], systems: [{ level: 'ok', headline: 'Нищо ново', chain: [] }] })); assert.equal(none.warn.hidden, true); assert.match(none.top.innerHTML, /Звукът е наред/);
  assert.match(runPage('phone.html', stateOf({ alerts: A5(1).map((a) => ({ ...a, seen: { at: Date.now(), by: 'Мак' } })) })).warns.innerHTML, /Техникът знае/); assert.match(runPage('phone.html', stateOf({ alerts: [], watch: { off: { at: Date.now() } } })).top.innerHTML, /Наблюдението е спряно/); assert.match(none.people.innerHTML, /Едно/);
  assert.doesNotThrow(() => runPage('phone.html', stateOf({ alerts: [], mics: [], systems: [] })));
});
test('pages: the hall screen says the first thing big, and never a thing that is accepted as normal', () => {
  const E = runPage('screen.html', stateOf({ alerts: A5(4) })); assert.match(E.head.innerHTML, /Нещо 1/); assert.equal((E.todo.innerHTML.match(/<li>/g) || []).length, 2); assert.match(E.path.innerHTML, /USB/); const S = stateOf({}); S.systems[0].alerts = [{ ...A5(1, 'crit')[0], verdict: 'normal' }]; S.systems[0].headline = 'Нищо ново'; assert.match(runPage('screen.html', S).head.innerHTML, /Нищо ново/); assert.match(runPage('screen.html', stateOf({ alerts: [], watch: { off: { at: Date.now() } } })).head.innerHTML, /спряно/);
});
test('pages: the musician finds the mix, the page to enter with a code opens', async () => {
  const ears = { list: [{ id: 'ear-1', who: 'Проба', fader: 60, mute: false, rows: [{ n: 7, name: 'Димитър', v: .5, mute: false }] }] }, E = runPage('ears.html', stateOf({ role: 'music', tempo: { state: 'steady', ms: 600 } }), { get: { '/api/ears': ears, '/api/help': { key: 1, rules: [{ title: 'Правило', steps: ['а'] }] } } }); await new Promise((r) => setTimeout(r, 20)); assert.match(E.who.innerHTML, /Проба/); assert.match(E.tempo.innerHTML, /100/); assert.match(E.rules.innerHTML, /Правило/); assert.doesNotThrow(() => runPage('pair.html', null));
});
test('link: a phone that slept opens the stream again by itself, does not load the page, and a removed one goes to the code', async () => {
  let now = 1e6, opened = 0, closed = 0, status = 200, tick; const on = {}, loc = { href: '/phone', hash: '', search: '', reload() { throw new Error('no reload'); } }, doc = { hidden: false, activeElement: null, documentElement: { dataset: {}, classList: { toggle() {} } }, querySelector: () => null, querySelectorAll: () => [], addEventListener: (k, f) => { on[k] = f; } };
  class ES { constructor() { opened++; ES.last = this; this.on = {}; } close() { closed++; } addEventListener(k, f) { this.on[k] = f; } }
  const ctx = vm.createContext({ console, JSON, Math, Set, URLSearchParams, Date: class extends Date { static now() { return now; } }, setInterval: (f) => { tick = f; }, setTimeout, addEventListener: (k, f) => { on[k] = f; }, localStorage: { getItem: () => null, setItem() {} }, EventSource: ES, fetch: async () => ({ status }), document: doc, location: loc }); vm.runInContext(APP['live.js'] + ';globalThis.L = Live;', ctx); const L = ctx.L; L.start(); assert.equal(opened, 1); ES.last.onmessage({ data: '{"v":"1"}' }); assert.equal(L.fresh, true);
  for (let i = 0; i < 5; i++) { now += 1000; tick(); } assert.equal(opened, 1); for (let i = 0; i < 3; i++) { now += 1000; tick(); } assert.equal(L.fresh, false); assert.equal(opened, 2); assert.equal(closed, 1); for (let i = 0; i < 60; i++) { now += 1000; tick(); } assert.ok(opened >= 4 && opened <= 7, `${opened} tries a minute`); doc.hidden = true; const n = opened; for (let i = 0; i < 90; i++) { now += 1000; tick(); } assert.equal(opened, n, 'asleep it does not try'); doc.hidden = false; on.visibilitychange(); assert.equal(opened, n + 1, 'awake it tries at once'); ES.last.on.beat({}); assert.equal(L.fresh, true); status = 401; now += 8000; tick(); now += 8000; tick(); await new Promise((r) => setTimeout(r, 5)); assert.equal(loc.href, '/pair');
});
test('headline: what a person called normal does not decide the first sentence', async () => {
  const { headline } = await import('./lib/sound.mjs'), up = { resting: false, mac: { streams: [], avbErrors: {}, devices: [] }, c32: { clock: 1 }, r24: { clock: 1 } }; assert.equal(headline([], up).headline, 'Пътят е цял до кросоувъра'); assert.match(headline([], up, 1).headline, /приетото за нормално/); assert.equal(headline([], up, 1).level, 'ok'); assert.equal(headline(A5(1, 'crit'), up).level, 'crit');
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
test('draft: „всичко по мрежата“ is honest about the channels whose reserve is not ready', () => {
  const list = allToNetwork(seen.c32); assert.ok(list.length > 15); const r = whatIf(copy(), list); assert.ok(r.bad > 0 && r.bad < list.length, `${r.bad} of ${list.length}`); assert.ok(r.groups.every((g) => g.title && Array.isArray(g.lines)));
  const lone = r.groups.flatMap((g) => g.lines).filter((l) => l.bad); assert.equal(lone.length, r.bad); for (const c of applyChanges(copy(), list).c32.channels.slice(0, 32)) assert.notEqual(c.src, 'usb');
});
test('draft: a wrong or foreign change is refused with words', () => {
  for (const x of [{ row: 'venu-1', what: 'in' }, { row: 'c32-99', what: 'in', src: 'avb', to: 1 }, { row: 'c32-7', what: 'in', src: 'avb', to: 999 }, { row: 'c32-7', what: 'fader', to: 1 }, { row: '__proto__', what: 'in' }]) assert.throws(() => applyChanges(copy(), [x]), /[а-я]/); assert.throws(() => applyChanges({}, [{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }]), /Още не съм виждал/);
});

test('draft: each form opens on what is true now, so one careless press changes nothing', () => {
  const S = copy(), data = patchOf(S), src = APP['draft.js'], cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b)), ctx = { Patch: { data, cols: data.cols }, esc: (x) => String(x ?? '') }; vm.runInNewContext(cut('const SRC_BG', '// ---- the panel at the side').replaceAll('const ', 'var '), ctx); let n = 0;
  for (const id of rowsOf(data).map((r) => r.id).filter((x) => /^(r24|c32|avb|sr|o32|ret|m24)-/.test(x))) for (const f of ctx.formsOf(id).matchAll(/data-what="(\w+)"([^]*?)<\/form>/g)) { if (['ear', 'send'].includes(f[1])) continue; const el = Object.fromEntries([...f[2].matchAll(/<select name="(\w+)"[^>]*>([^]*?)<\/select>/g)].map((s) => [s[1], { value: (s[2].match(/value="([^"]*)" selected/) || s[2].match(/value="([^"]*)"/))[1] }])); if (Object.values(el).some((x) => x.value === '')) continue; const r = whatIf(S, [{ ...ctx.changeOf(id, { dataset: { what: f[1] }, elements: el }) }]); assert.ok(r.steps[0].same, `${id} ${f[1]}: ${r.steps[0].from} → ${r.steps[0].to}`); n++; }
  assert.ok(n > 150, `only ${n} forms`);
});

// ---------- roads, cards ----------
test('roads: when the console names nobody for its AVB inputs, it hears the other console number for number (seen on 27.12)', () => {
  const con = { hears: Array.from({ length: 8 }, () => ({ who: '' })) }; assert.deepEqual(hearsOf(con, 'r24').map((h) => h.send), [1, 2, 3, 4, 5, 6, 7, 8]); assert.deepEqual(heardOn(con, 'r24', 29), { who: 'r24', n: 29 }); assert.deepEqual(hearsOf({ hears: [{ who: 'mac', send: 1 }] }, 'r24'), [{ who: 'mac', send: 1 }]);
});
test('card: one channel told in one place, for every named channel', () => {
  const all = cards(seen); assert.ok(all.length > 30); for (const { id } of all) { const c = cardOf(seen, id); assert.ok(c.id === id || c.steps.some((x) => x.id === id), `${id} is not on its own card`); assert.ok(c.name); assert.ok(c.steps.length, id); assert.ok(Array.isArray(c.ears)); if (c.stop) assert.ok(c.stop.text && c.stop.at, id); }
  assert.equal(cardOf(seen, 'c32-99'), null); assert.equal(cardOf(seen, 'x'), null); const n = seen.c32.channels.find((c) => c.name && !c.mute && mainBy(seen.c32)[c.n]).n, S = copy(); S.c32.channels[n - 1].mute = true; assert.match(cardOf(S, `c32-${n}`).stop.text, /mute/);
});

// ---------- history ----------
test('history: the whole state is kept with each arrangement, an old list-only one still compares', () => {
  const dir = tmp(), W = new WiringLog(dir), S = copy(), t = new Date('2026-12-28T10:00:00Z'); let id = null; for (let i = 0; i < 12 && !id; i++) id = W.record(wiringOf(S), new Date(+t + i * 60000), { seen: S })?.id || W.list()[0]?.id || null; assert.ok(id, 'recorded'); assert.equal(W.list()[0].whole, true); assert.equal(cable(patchOf(W.seen(id))), cable(patchOf(S)));
  const N = applyChanges(S, [{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }, { row: 'sr-3', what: 'in', leg: 0, bus: 'avb', to: 11 }]), d = differAll(allWires(S), allWires(N), N); assert.ok(d.length >= 2); assert.ok(d.every((x) => x.row && x.from !== x.to)); assert.equal(diffWiring({ a: 'undefined празно' }, { a: 'USB 1' })[0].from, 'празно');
  assert.equal(new WiringLog(dir).seen(id).c32.channels.length, S.c32.channels.length, 'survives a restart'); assert.equal(W.seen('../../x'), null); fs.rmSync(dir, { recursive: true });
});

// ---------- the day ----------
test('day: troubles, sermon, recording and events from the diary; a switched off system is not a trouble', () => {
  const dir = tmp(); fs.mkdirSync(path.join(dir, 'diary')); const L = ['09:00:00** Начало: пуснато', '09:10:00** Внимание: Свири се, а групата „DRMS“ е на mute. Kick', '09:11:00** Отмина: Свири се, а групата „DRMS“ е на mute', '09:12:00** Внимание: Свири се, а групата „DRMS“ е на mute. Kick', '09:15:00** Отмина: Свири се, а групата „DRMS“ е на mute', '10:00:00** За знание: Режим проповед. Само един', '10:20:00** Не се вижда: Режим проповед', '10:30:00** Промяна: 32-ката: извикана е сцена/проект „5“ (3 следени параметъра)', '10:31:00** Промяна: 24R, S1: gain 1 → 2', '12:00:00** Внимание: Нямам връзка с 24R. Пултът не отговаря', '15:00:00** Отмина: Нямам връзка с 24R'];
  fs.writeFileSync(path.join(dir, 'diary', '2026-12-20.md'), '# ден\n' + L.map((x) => `- **${x}`).join('\n')); assert.deepEqual(days(dir), ['2026-12-20']); assert.equal(linesOf(dir, '../x'), null); assert.equal(linesOf(dir, '2026-12-20').length, L.length);
  const d = dayOf(dir, '2026-12-20', null), T = d.spans.filter((s) => s.kind === 'trouble'); assert.equal(T.length, 1, 'the same trouble within two minutes is one'); assert.equal(T[0].times, 2); assert.equal(Math.round((d.spans.find((s) => s.kind === 'sermon').to - d.spans.find((s) => s.kind === 'sermon').from) / 60000), 20); assert.equal(d.spans.filter((s) => s.kind === 'off').length, 1); assert.equal(d.sum.changes, 2); assert.equal(d.busy.length, 2); assert.equal(d.marks.filter((m) => m.kind === 'scene').length, 1);
  const loud = [[d.from + 1, -10], [+new Date('2026-12-20T13:00:00'), -20]], s = quietOff(storyOf(linesOf(dir, '2026-12-20')), loud); assert.equal(s.spans.filter((x) => x.kind === 'off').length, 0, 'if something was heard, the lost connection is a trouble'); assert.equal(dayOf(dir, '2026-12-21', null), null); fs.rmSync(dir, { recursive: true });
});

// ---------- the server ----------
async function serve(more, run) {
  const dir = tmp(), port = 20000 + Math.floor(Math.random() * 8000), p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', at('server.mjs'), ...more, '--port', String(port), '--data', dir, '--access', path.join(dir, 'access.json')], { stdio: ['ignore', 'pipe', 'inherit'] });
  try { await new Promise((ok, no) => { p.stdout.once('data', ok); p.once('exit', () => no(new Error('server ended'))); }); await new Promise((r) => setTimeout(r, 400)); return await run(`http://localhost:${port}`, port, dir); } finally { p.kill('SIGTERM'); await new Promise((r) => { p.once('exit', r); setTimeout(r, 3000); }); fs.rmSync(dir, { recursive: true, force: true }); }
}
const send = (u, b, h = {}) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
test('web: everything the old program answered, the new one answers in the same shape', async () => {
  await serve(['--replay'], async (L) => { const was = golden('api'), is = await askAll(L); assert.deepEqual(is.pages, was.pages); for (const k of ['gets', 'posts']) for (const u of Object.keys(was[k])) { assert.equal(is[k][u].status, was[k][u].status, u); assert.deepEqual(lost(was[k][u].shape, is[k][u].shape), [], u); } });
});
test('web: the new roads: card, day, draft, was, seen by, good with a word, help for the musician, the old look', async () => {
  await serve(['--replay'], async (L) => {
    const j = async (u) => { const r = await fetch(L + u); return [r.status, await r.json()]; }; await send(L + '/api/frame', { i: 3 });
    for (const f of fs.readdirSync(at('app')).filter((x) => /\.(js|css)$/.test(x))) { const r = await fetch(`${L}/app/${f}`); assert.equal(r.status, 200, f); assert.match(r.headers.get('content-type'), f.endsWith('css') ? /css/ : /javascript/); } assert.equal((await fetch(L + '/app/..%2fserver.mjs')).status, 404); assert.equal((await fetch(L + '/old')).status, 200);
    assert.equal((await j('/api/card?id=c32-7'))[1].id, 'c32-7'); assert.equal((await j('/api/card?id=zz'))[0], 404); const D = (await j('/api/days'))[1], list = Array.isArray(D) ? D : D.days; assert.ok(Array.isArray(list)); assert.equal((await j('/api/day?d=..%2f..%2fx'))[0], 404);
    const w = await (await send(L + '/api/whatif', { changes: [{ row: 'c32-7', what: 'in', src: 'avb', to: 3 }] })).json(); assert.equal(w.steps.length, 1); assert.ok(w.patch.cols); const net = await (await send(L + '/api/whatif', { preset: 'net' })).json(); assert.ok(net.changes.length > 15); const bad = await send(L + '/api/whatif', { changes: [{ row: 'q', what: 'z' }] }); assert.ok(bad.status >= 400 || (await bad.json()).error);
    await send(L + '/api/frame', { i: 0 }); const s0 = (await j('/api/state'))[1], a = s0.systems[0].alerts.find((x) => /crit|warn/.test(x.level)); assert.ok(a); assert.equal((await send(L + '/api/ack', { id: a.id })).status, 200); const s1 = (await j('/api/state'))[1]; assert.ok(s1.systems[0].alerts.find((x) => x.id === a.id).seen?.at); assert.equal((await send(L + '/api/ack', { id: 'няма такова' })).status, 404); assert.ok(Array.isArray(s1.people) && s1.people.length > 3);
    await send(L + '/api/frame', { i: 3 }); assert.equal((await send(L + '/api/good', { note: 'Проба с дума' })).status, 200); assert.ok((await j('/api/state'))[1].diary.some((x) => /Проба с дума/.test(x.text))); const h = (await j('/api/help'))[1]; assert.ok(h.rules.length > 3); assert.ok(h.rules.every((r) => r.title && r.steps));
    const guide = (await j('/api/guide'))[1]; assert.ok(guide.rules.length > h.rules.length);
  });
});
test('web: three modes, each with its own page and no more than it needs', { skip: !lanAddresses().length }, async () => {
  await serve(['--replay', '--lan'], async (L, port) => {
    const F = `http://${lanAddresses()[0].address}:${port}`, get = (u, cookie) => fetch(F + u, { redirect: 'manual', headers: cookie ? { cookie } : {} }), join = async (role) => { const c = await (await send(L + '/api/access/code', { role })).json(), r = await send(F + '/api/pair', { code: c.code, name: role }, { origin: F }); return r.headers.get('set-cookie').split(';')[0]; };
    assert.deepEqual([ROLES.view, ROLES.music, ROLES.team], ['доброволец', 'музикант', 'техник']); for (const u of ['/pair', '/app/base.css', '/app/live.js', '/app.webmanifest', '/icon-180.png']) assert.equal((await get(u)).status, 200, `${u} is needed before the code`); for (const u of ['/', '/app/app.js', '/api/card?id=c32-7', '/api/days', '/old']) assert.notEqual((await get(u)).status, 200, u);
    await send(L + '/api/frame', { i: 3 }); const view = await join('view'), music = await join('music'), team = await join('team'); for (const [c, page] of [[view, '/phone'], [music, '/ears']]) { assert.equal((await get('/', c)).headers.get('location'), page); assert.equal((await get(page, c)).status, 200); for (const u of ['/api/card?id=c32-7', '/api/was?id=x', '/api/days', '/api/day?d=2026-12-27', '/app/app.js', '/old', '/api/patch']) assert.equal((await get(u, c)).status, 403, `${page} ${u}`); for (const [u, b] of [['/api/whatif', { changes: [] }], ['/api/ack', { id: 'x' }], ['/api/good', {}]]) assert.equal((await send(F + u, b, { cookie: c, origin: F })).status, 403, u); }
    assert.equal((await get('/api/help', music)).status, 200); assert.equal((await get('/api/help', view)).status, 403); assert.equal((await get('/', team)).status, 200); assert.equal((await get('/api/card?id=c32-7', team)).status, 200); assert.equal((await send(F + '/api/access/code', { role: 'view' }, { cookie: team, origin: F })).status, 403);
    assert.match((await get('/phone', view)).headers.get('set-cookie'), /^nb=.{43}; .*HttpOnly; SameSite=Strict; Max-Age=15552000/, 'a phone that is used is not asked again'); assert.equal((await get('/pair')).headers.get('set-cookie'), null);
    const v = await (await get('/api/state', view)).json(); assert.ok(v.people.length); assert.ok(Array.isArray(v.alerts)); for (const a of v.alerts) assert.ok((a.steps || []).length <= 2); for (const k of ['trace', 'diary', 'issues', 'ears', 'devices']) assert.equal(v[k] ?? v.systems[0][k], undefined, k);
  });
});
test('version: a change in app/ makes a new version also for the program that runs now', () => {
  const d = tmp(); for (const s of ['lib', 'ui', 'app']) fs.mkdirSync(path.join(d, s)); fs.writeFileSync(path.join(d, 'server.mjs'), '1'); fs.writeFileSync(path.join(d, 'ui/index.html'), '1'); const a = stamp(d).v; fs.writeFileSync(path.join(d, 'ui/pages.js'), '// sign'); assert.notEqual(stamp(d).v, a); fs.rmSync(d, { recursive: true }); assert.match(text('tools/release.mjs'), /appHash/);
});
