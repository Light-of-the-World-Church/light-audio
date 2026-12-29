// roads.mjs: the road of every single sound in any building. It is put together from two things: topology.json (what connects the devices) and what the readers tell
// (what goes where inside a device). “Connections”, “Levels” and “Draft” of a building with other devices than ours are drawn from here. Pure: nothing here asks a device.
//   places   device|in|usb|3   device|ch|3   device|mix|Main   device|out|usb|3   device|end
//   edges    from place to place. link = the number of the connection in topology.json; without it the sound goes inside a device
// What is not known is never guessed: a sound that enters a device about which nobody has said what happens inside, stops there with “not known”, not with “lost”.
import { range, insideOf, study } from './topology.mjs';
const list = (x) => (Array.isArray(x) ? x : []), isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x), each = (r) => Array.from({ length: r[1] - r[0] + 1 }, (_, i) => r[0] + i), key = (...p) => p.join('|'), uniq = (a) => [...new Set(a)];
const NOBODY = 'nobody'; // why a sound stops, in one word that the page turns into a sentence: 'mute', 'down' (the fader), 'nobody' (takes it from here), 'off' (its device)
export const KEEPS = { recorder: true, stream: true }; // a sound that comes here has arrived: it is recorded, or nobody has said where the stream goes
// Does a reader say what goes where, or only which channels there are?
export const tellsRoads = (s) => !!s && (list(s.outs).length > 0 || list(s.channels).some((c) => c.from?.length || c.to?.length));

export function graphOf(T, { cards }, state = {}) {
  const D = isObject(T?.devices) ? T.devices : {}, nodes = new Map(), edges = [], links = [], know = {};
  const add = (id, x) => { const o = nodes.get(id); if (!o) nodes.set(id, { id, ...x }); else for (const [k, v] of Object.entries(x)) if (o[k] === undefined || o[k] === '') o[k] = v; return id; };
  const port = (dev, kind, by, n) => add(key(dev, kind, by, n), { dev, kind, by, n }), chan = (dev, n, x = {}) => add(key(dev, 'ch', n), { dev, kind: 'ch', n, ...x }), hub = (dev, name) => add(key(dev, 'all', name), { dev, kind: 'all', name: '' });
  // The mix is found also when somebody writes “main” and the console says “Main”.
  const mixes = {}, mix = (dev, name, x = {}) => { const m = mixes[dev] ??= new Map(), k = String(name).toLowerCase(); if (!m.has(k)) m.set(k, add(key(dev, 'mix', name), { dev, kind: 'mix', name: String(name) })); return add(m.get(k), x); }, edge = (a, b, x = {}) => { edges.push({ a, b, ...x }); };
  const here = (id) => Object.hasOwn(D, id) && isObject(D[id]), devices = Object.keys(D).filter((id) => here(id) && !D[id].end);
  for (const id of Object.keys(D)) if (here(id) && D[id].end) add(key(id, 'end'), { dev: id, kind: 'end', name: String(D[id].end) }); // people are there also when nothing comes to them any more
  // 1. Inside: the reader is stronger than the file, because it sees how the device is set now.
  for (const id of devices) {
    const d = D[id], s = state[id]; list(d.names).forEach((name, i) => { if (typeof name === 'string' && name) chan(id, i + 1, { name }); }); for (const c of list(s?.channels)) chan(id, c.n, { name: c.name, ...(c.mute && { mute: true }), ...(c.down && { down: true }), ...(!s.old && Number.isFinite(c.db) && { db: c.db }) });
    if (tellsRoads(s)) { know[id] = 'reader'; const shut = new Map(list(s.mixes).filter((m) => m.mute).map((m) => [m.name.toLowerCase(), true]));
      for (const m of list(s.mixes)) { const me = mix(id, m.name, m.mute ? { mute: true } : {}); for (const f of list(m.from)) edge(port(id, 'in', f.by, f.n), me); for (const t of list(m.to)) edge(me, mix(id, t), m.mute ? { shut: 'mute' } : {}); }
      for (const c of list(s.channels)) { const me = key(id, 'ch', c.n); for (const f of list(c.from)) edge(port(id, 'in', f.by, f.n), me); for (const m of list(c.to)) edge(me, mix(id, m), c.mute ? { shut: 'mute' } : c.down && /^main/i.test(m) ? { shut: 'down' } : {}); }
      for (const o of list(s.outs)) { const c = o.ch && s.channels.find((x) => x.n === o.ch), a = o.ch ? chan(id, o.ch) : o.mix ? mix(id, o.mix) : o.in ? port(id, 'in', o.in.by, o.in.n) : null; if (a) edge(a, port(id, 'out', o.by, o.n), (o.after && c?.mute) || (o.mix && shut.has(o.mix.toLowerCase())) ? { shut: 'mute' } : {}); } }
    else { const I = insideOf(D, id, list(T.links)); if (!I.list.length) continue; know[id] = 'file';
      for (const { from, to, ch } of I.list) { const N = ch ? each(ch) : [];
        if (from?.r && !ch) { each(from.r).forEach((n, i) => edge(port(id, 'in', from.by, n), to.mix ? mix(id, to.mix) : port(id, 'out', to.by, to.r[0] + i))); continue; }
        if (from?.mix) { for (const n of to?.r ? each(to.r) : []) edge(mix(id, from.mix), port(id, 'out', to.by, n)); continue; }
        N.forEach((n, i) => { const me = chan(id, n); if (from) edge(port(id, 'in', from.by, from.r[0] + i), me); if (to?.mix) edge(me, mix(id, to.mix)); else if (to) edge(me, port(id, 'out', to.by, to.r[0] + i)); }); } }
  }
  // 2. Between the devices: “1-24” is 24 cables. Without numbers it is one cable that carries everything that the road says.
  list(T?.links).forEach((l, i) => {
    if (!isObject(l) || !here(l.from) || !here(l.to) || D[l.from].end) return; const o = range(l.out), n = range(l.in), open = `*${i}`, end = D[l.to].end;
    const A = o ? each(o).map((k) => port(l.from, 'out', l.by, k)) : [port(l.from, 'out', l.by, open)], B = end ? [key(l.to, 'end')] : n ? each(n).map((k) => port(l.to, 'in', l.by, k)) : [port(l.to, 'in', l.by, open)];
    const loose = !end && A.length !== B.length, pairs = A.length === B.length ? A.map((a, k) => [a, B[k]]) : A.length === 1 ? B.map((b) => [A[0], b]) : B.length === 1 ? A.map((a) => [a, B[0]]) : A.slice(0, B.length).map((a, k) => [a, B[k]]);
    links.push({ i, from: l.from, to: l.to, by: l.by, spare: !!l.spare, pairs }); for (const [a, b] of pairs) edge(a, b, { link: i, by: l.by, ...(loose && { loose: true }), ...(l.spare && { spare: true }) }); if (l.mix && !list(state[l.from]?.outs).some((x) => A.includes(key(l.from, 'out', x.by, x.n)))) for (const a of A) edge(mix(l.from, l.mix), a);
  });
  // 3. A cable without numbers, and a device of which nobody has said what is inside: what the road says is believed, and marked as only said (loose).
  const fed = new Set(edges.map((e) => e.b)), leaves = new Set(edges.map((e) => e.a)), star = (x) => String(x.n).startsWith('*'); for (const id of devices) { const mine = [...nodes.values()].filter((x) => x.dev === id), ins = mine.filter((x) => x.kind === 'in'), outs = mine.filter((x) => x.kind === 'out'), openOut = outs.filter((x) => star(x) && !fed.has(x.id)), openIn = ins.filter((x) => star(x) && !leaves.has(x.id));
    if (know[id]) { const told = new Set(outs.filter((x) => fed.has(x.id)).map((x) => x.by)), unsaid = [...openOut, ...outs.filter((x) => !star(x) && !fed.has(x.id) && !told.has(x.by))]; if (unsaid.length) { const all = hub(id, 'all'); for (const c of mine.filter((x) => x.kind === 'ch' || x.kind === 'mix')) edge(c.id, all, { loose: true, ...(c.mute && { shut: 'mute' }) }); for (const o of unsaid) edge(all, o.id, { loose: true }); } } // nobody says what leaves there: a cable without numbers, or a kind of output that the reader never mentions
    else { if (openOut.length) { const all = hub(id, 'all'); for (const x of ins) edge(x.id, all, { loose: true }); for (const o of openOut) edge(all, o.id, { loose: true }); } const sure = outs.filter((x) => !star(x) && !fed.has(x.id)); if (openIn.length && sure.length) { const any = hub(id, 'any'); for (const x of openIn) edge(x.id, any, { loose: true }); for (const o of sure) edge(any, o.id, { loose: true }); } } }
  const from = new Map(), into = new Map(); for (const e of edges) { (from.get(e.a) || from.set(e.a, []).get(e.a)).push(e); (into.get(e.b) || into.set(e.b, []).get(e.b)).push(e); }
  const passes = new Set(links.filter((l) => !l.spare).map((l) => l.from)), arrives = (x) => { const k = cards[D[x.dev]?.card]?.kind; return x.kind === 'end' || (x.kind === 'in' && !!KEEPS[k] && (k === 'recorder' || !passes.has(x.dev))); }; return { D, nodes, edges, from, into, links, know, arrives };
}

// Follows one sound to everywhere it comes. A muted channel, or a spare road that nobody has switched on, lets nothing through.
export function follow(G, start) {
  const seen = new Map([[start, false]]), todo = [start], ends = new Map(), blind = new Set(), stops = [], via = [];
  while (todo.length) { const id = todo.shift(), n = G.nodes.get(id), loose = seen.get(id), next = (G.from.get(id) || []).filter((e) => !e.spare); if (n.kind === 'ch') via.push(id); if (G.arrives(n) && !(ends.get(n.dev) === false)) ends.set(n.dev, loose);
    if (!next.length && !G.arrives(n)) { if (n.kind === 'in' && !G.know[n.dev]) blind.add(n.dev); else stops.push({ at: id, why: NOBODY }); }
    for (const e of next) { if (e.shut) { if (!stops.some((x) => x.at === id && x.why === e.shut)) stops.push({ at: id, why: e.shut }); continue; } const l = loose || !!e.loose; if (!seen.has(e.b) || (seen.get(e.b) && !l)) { seen.set(e.b, l); todo.push(e.b); } } }
  // Two channels that carry the same sound into one mix: it is heard twice, louder and hollow.
  const twice = [...seen.keys()].filter((id) => G.nodes.get(id).kind === 'mix' && uniq((G.into.get(id) || []).filter((e) => seen.has(e.a) && !e.shut && !e.spare).map((e) => e.a)).length > 1);
  return { seen, ends, blind: [...blind], stops, via: uniq(via), twice };
}
// Both devices are read, and both use numbers that the file does not mention: the sound really goes there, but the drawing would show that it stops. So it is said, not corrected.
export function beyond(G, T, state = {}) {
  const out = [], told = (id) => tellsRoads(state[id]) && !state[id].old, nums = (a) => uniq(a.filter(Number.isInteger)).sort((x, y) => x - y), pairs = uniq(G.links.filter((l) => !l.spare && told(l.from) && told(l.to) && range(T.links[l.i].out) && range(T.links[l.i].in)).map((l) => key(l.from, l.to, l.by)));
  for (const p of pairs) { const [from, to, by] = p.split('|'), mine = G.links.filter((l) => l.from === from && l.to === to && l.by === by && range(T.links[l.i].out) && range(T.links[l.i].in)), O = mine.map((l) => range(T.links[l.i].out)), I = mine.map((l) => range(T.links[l.i].in)), step = uniq(O.map((o, k) => I[k][0] - o[0])); if (step.length !== 1) continue; // numbered in more than one way: nobody can say where the next number goes
    const sent = nums(list(state[from].outs).filter((x) => x.by === by).map((x) => x.n)), heard = new Set(nums([...list(state[to].channels), ...list(state[to].mixes)].flatMap((c) => list(c.from).filter((x) => x.by === by).map((x) => x.n)))), other = (list_, side, id) => G.links.some((l) => l[side] === id && l.by === by && !mine.includes(l) && list_(l));
    const more = sent.filter((n) => !O.some((o) => n >= o[0] && n <= o[1]) && heard.has(n + step[0]) && !other((l) => { const r = range(T.links[l.i].out); return !r || (n >= r[0] && n <= r[1]); }, 'from', from)); if (more.length) out.push({ from, to, by, n: more, step: step[0], have: mine.map((l) => T.links[l.i].out).join(', ') }); }
  return out;
}
// Every sound: a place where something enters the first device of a road. Its name is the name of the first channel that takes it.
export function soundsOf(G, T) {
  const taken = new Set(G.edges.filter((e) => e.link !== undefined).map((e) => e.b)), firsts = uniq([...list(T?.flows).map((f) => list(f?.goes)[0]), ...Object.keys(G.D).filter((id) => !G.links.some((l) => l.to === id))]), out = [];
  for (const dev of firsts) { const mine = [...G.nodes.values()].filter((x) => x.dev === dev && x.kind !== 'end' && G.from.has(x.id) && !taken.has(x.id) && !(G.into.get(x.id) || []).length).sort((a, b) => String(a.by).localeCompare(String(b.by)) || (Number(a.n) || 0) - (Number(b.n) || 0));
    for (const x of mine) { const f = follow(G, x.id), names = uniq(f.via.filter((v) => G.nodes.get(v).dev === dev).map((v) => G.nodes.get(v).name).filter(Boolean)), name = names.slice(0, 2).join(', ') || f.via.map((v) => G.nodes.get(v).name).find(Boolean) || ''; out.push({ id: x.id, dev, n: Number(x.n) || null, ...(x.by && { by: x.by }), name, all: x.kind === 'all' || x.kind === 'mix', ...f }); } }
  return out;
}
// A sound that comes back to where it already was. Only over what is really known; a road that is only said cannot howl.
export function circlesOf(G) {
  const state = new Map(), found = new Set(), sure = (id) => (G.from.get(id) || []).filter((e) => !e.spare && !e.loose && !e.shut);
  for (const id of G.nodes.keys()) { if (state.has(id)) continue; const stack = [[id, sure(id), 0]]; state.set(id, 1); while (stack.length) { const top = stack.at(-1); if (top[2] >= top[1].length) { state.set(top[0], 2); stack.pop(); continue; } const e = top[1][top[2]++], s = state.get(e.b); if (s === 1) { const at = stack.findIndex((x) => x[0] === e.b), devs = uniq(stack.slice(at).map((x) => G.nodes.get(x[0]).dev)); found.add(devs.sort().join('|')); } else if (!s) { state.set(e.b, 1); stack.push([e.b, sure(e.b), 0]); } } }
  return [...found].map((x) => x.split('|'));
}

// One road of the file as columns: for each device what enters, the channels, the mixes, what leaves. Only the numbers that this road uses.
function roadOf(G, f) {
  const goes = list(f.goes).filter((id) => Object.hasOwn(G.D, id)), between = (a, b) => G.links.filter((l) => l.from === a && l.to === b), inside = (e, dev) => e.link === undefined && G.nodes.get(e.a).dev === dev && G.nodes.get(e.b).dev === dev;
  const walk = (starts, map, end, dev) => { const seen = new Set(starts), todo = [...starts]; while (todo.length) for (const e of map.get(todo.shift()) || []) if (inside(e, dev) && !seen.has(e[end])) { seen.add(e[end]); todo.push(e[end]); } return seen; };
  const order = (a, b) => String(a.by || '').localeCompare(String(b.by || '')) || (Number(a.n) || 0) - (Number(b.n) || 0) || String(a.name || '').localeCompare(String(b.name || ''));
  const steps = goes.map((dev, k) => {
    if (G.D[dev].end) return { dev, end: true, cols: [[key(dev, 'end')]] }; const ins = k ? uniq(between(goes[k - 1], dev).flatMap((l) => l.pairs.map((p) => p[1]))) : [], outs = k < goes.length - 1 ? uniq(between(dev, goes[k + 1]).flatMap((l) => l.pairs.map((p) => p[0]))) : [];
    const on = walk(ins, G.from, 'b', dev), back = walk(outs, G.into, 'a', dev), pick = (kind) => [...(ins.length ? on : back)].filter((id) => kind.includes(G.nodes.get(id).kind)), mid = pick(['mix', 'all']).filter((id) => !outs.length || back.has(id));
    const cols = [[...ins, ...(ins.length ? [] : pick(['in']))], pick(['ch']), mid, outs].map((c) => uniq(c).filter((id) => G.nodes.has(id)).sort((a, b) => order(G.nodes.get(a), G.nodes.get(b)))); return { dev, know: G.know[dev] || null, cols };
  });
  return { what: String(f.what || '?'), steps };
}
// The same devices one level higher: a box for each, a row for each group of channels that goes the same way.
function planOf(G, S, T, kinds, state) {
  const at = {}, boxes = [], lines = [], end = (id) => !!G.D[id].end; for (const f of list(T.flows)) list(f?.goes).forEach((id, i) => { if (Object.hasOwn(G.D, id) && !end(id)) at[id] ??= i; }); for (const l of G.links) { at[l.from] ??= 0; if (!end(l.to)) at[l.to] ??= at[l.from] + 1; } for (const l of G.links) if (end(l.to)) at[l.to] = Math.max(at[l.to] || 0, at[l.from] + 1); // people stand right after the device from which they hear, so that no line passes behind another device
  const box = {}, names = new Map(S.read.map((r) => [r.id, r.name])), joined = new Map(S.computers.map((c) => [c.id, c])); for (const id of Object.keys(G.D).sort((a, b) => end(a) - end(b))) { if (!G.links.some((l) => l.from === id || l.to === id)) continue; const d = G.D[id]; boxes.push(box[id] = { id, col: at[id], title: d.end ? String(d.end) : id, sub: d.end ? '' : [names.get(id), d.on && `on “${d.on}”`].filter(Boolean).join(' · '), rows: [], ...(d.end && { end: true }) }); }
  for (const { i, from, to, by } of G.links) { const l = T.links[i], row = (id, side, r, word) => { const rid = `${id}.${side}.${by}.${r ? r.join('-') : word}`; if (!box[id].rows.some((x) => x.id === rid)) box[id].rows.push({ id: rid, side, kind: by, kindName: kinds[by]?.name || by, from: r?.[0] || 0, to: r?.[1] || 0, note: '' }); return rid; };
    const a = row(from, 'out', range(l.out), 'all'), b = row(to, 'in', range(l.in), 'all'), put = (id, rid, text) => { const x = box[id].rows.find((y) => y.id === rid); x.note = [x.note, text].filter(Boolean).join(', '); }; put(from, a, `→ ${G.D[to].end || to}${l.spare ? ' (spare)' : ''}`); put(to, b, `← ${from}${l.spare ? ' (spare)' : ''}`); lines.push({ a, b, kind: by, ...(l.spare && { n: 0 }) }); }
  for (const b of boxes) { const c = joined.get(G.D[b.id].on || b.id); if (c && c.parts.length > 1) for (const r of b.rows) { const p = c.parts.find((x) => x.by === r.kind)?.[r.side]; if (p && r.from) r.note += `; ${p[0] + r.from - 1}–${p[0] + r.to - 1} in the joined device`; } }
  return { boxes, lines, warn: beyond(G, T, state).map((x) => `“${x.from}” → “${x.to}”, ${kinds[x.by]?.name || x.by}: both devices also use ${x.n.slice(0, 8).join(', ')}, but topology.json has only ${x.have}. The drawing stops there until it is written.`), heads: Array.from({ length: Math.max(0, ...boxes.map((b) => b.col)) + 1 }, () => ''), kinds: uniq(lines.map((l) => l.kind)) };
}

// Everything that the pages need, for one moment. look = what the page “Topology” knows about each device (level and words).
export function viewOf(T, C, state = {}, S = study(T, C)) {
  const G = graphOf(T, C, state), sounds = soundsOf(G, T), names = new Map(S.read.map((r) => [r.id, r.name])), colour = new Map(), mixed = new Set();
  sounds.forEach((s, i) => { s.c = i % 33 + 1; for (const id of s.seen.keys()) if (colour.has(id)) mixed.add(id); else colour.set(id, s.c); });
  const reached = new Set(sounds.flatMap((s) => [...s.seen.keys()])), spare = new Set(G.edges.filter((e) => e.spare).flatMap((e) => [e.a, e.b])), fed = (id) => reached.has(id) || (G.into.get(id) || []).some((e) => !e.spare);
  const roads = list(T.flows).filter(isObject).map((f) => roadOf(G, f)), used = new Set([...roads.flatMap((r) => r.steps.flatMap((s) => s.cols.flat())), ...sounds.flatMap((s) => [s.id, ...s.via])]);
  const nodes = Object.fromEntries([...used].map((id) => { const { id: _, db, ...x } = G.nodes.get(id), ends = G.arrives(G.nodes.get(id)), left = (G.from.get(id) || []).filter((e) => !e.spare); return [id, { ...x, ...(!mixed.has(id) && colour.has(id) && { c: colour.get(id) }), ...(ends && reached.has(id) && { arrives: true }), ...(spare.has(id) && (!left.length || !fed(id)) ? { waits: true } : !ends && !left.length && (x.kind === 'in' && !G.know[x.dev] ? { blind: true } : { stop: true })) }]; }));
  const devices = Object.keys(G.D).filter((id) => isObject(G.D[id])).map((id) => ({ id, name: G.D[id].end ? String(G.D[id].end) : names.get(id) || id, ...(G.D[id].end && { end: true }), know: G.know[id] || null, ...(state[id]?.old && { old: true }), ...(list(state[id]?.channels).length && { channels: state[id].channels.map((c) => ({ n: c.n, name: c.name || '', ...(c.mute && { mute: true }), ...(c.down && { down: true }), ...(c.from?.length && { from: c.from }) })) }), kinds: uniq(G.links.filter((l) => l.to === id).map((l) => l.by)) }));
  const say = (s) => ({ id: s.id, dev: s.dev, n: s.n, by: s.by, name: s.name, c: s.c, ...(s.all && { all: true }), ends: [...s.ends].map(([id, loose]) => ({ id, ...(loose && { loose: true }) })), blind: s.blind, stops: s.stops.filter((x) => !s.ends.size || x.why !== NOBODY), via: s.via });
  return { name: String(T.name || ''), devices, nodes, edges: G.edges.filter((e) => used.has(e.a) && used.has(e.b)), roads, sounds: sounds.map(say), plan: planOf(G, S, T, C.kinds, state), links: G.links.map(({ i, from, to, by, spare }) => ({ i, from, to, by, out: T.links[i].out || '', in: T.links[i].in || '', ...(T.links[i].mix && { mix: T.links[i].mix }), spare })), kinds: Object.fromEntries(Object.entries(C.kinds).map(([k, v]) => [k, v.name])), circles: circlesOf(G) };
}

// ---- the draft. The changes are put on a copy of the file and of what the readers tell, and the copy goes through the same functions, so the draft never knows less than the picture.
//   { what:'off', dev }   { what:'cut', link }   { what:'spare', link }   { what:'move', link, out, in }   { what:'link', from, to, by, out, in }   { what:'takes', dev, ch, by, n }   { what:'mute', dev, ch, on }
export function changed(T0, C, state0, changes) {
  if (!Array.isArray(changes) || changes.length > 64) throw new Error('There are no changes to work out.'); const T = structuredClone(T0), state = structuredClone(state0 || {}), no = (t) => { throw new Error(t); }, off = new Set(), cut = new Set();
  const link = (i) => (Number.isInteger(i) && isObject(T.links?.[i]) ? T.links[i] : no('There is no such connection.')), dev = (id) => (typeof id === 'string' && Object.hasOwn(T.devices || {}, id) && isObject(T.devices[id]) ? T.devices[id] : no('There is no such device.')), chans = (v) => { const s = String(v ?? '').trim().slice(0, 20); return range(s) === undefined ? no('Channels are written like “1-24” or “7”.') : s || undefined; };
  const channel = (x) => { dev(x.dev); const c = tellsRoads(state[x.dev]) && list(state[x.dev].channels).find((y) => y.n === x.ch); return c || no('Nothing that reads this device tells about its channels, so I cannot work it out.'); };
  for (const x of changes) { switch (x?.what) {
    case 'off': if (dev(x.dev).end) no('Here people listen, there is nothing to switch off.'); off.add(x.dev); break; case 'cut': link(x.link); cut.add(x.link); break; case 'spare': delete link(x.link).spare; break;
    case 'move': Object.assign(link(x.link), { out: chans(x.out), in: chans(x.in) }); break; case 'link': dev(x.from); dev(x.to); if (!Object.hasOwn(C.kinds, x.by)) no('This kind of connection is not known.'); (T.links ??= []).push({ from: x.from, to: x.to, by: x.by, out: chans(x.out), in: chans(x.in) }); break;
    case 'takes': { const c = channel(x), n = Number(x.n); if (!Object.hasOwn(C.kinds, x.by) || !Number.isInteger(n) || n < 1 || n > 512) no('The number has to be from 1 to 512.'); c.from = [{ by: x.by, n }]; break; } case 'mute': { const c = channel(x); if (x.on) c.mute = true; else delete c.mute; break; } default: no('Unknown change.'); } }
  for (const id of Object.keys(T.devices || {})) if (off.has(T.devices[id]?.on)) off.add(id); T.links = list(T.links).map((l, i) => (cut.has(i) || off.has(l?.from) || off.has(l?.to) ? null : l)); return { T, state, off };
}
export function tryOut(T0, C, state0, changes) {
  const { T, state, off } = changed(T0, C, state0, changes), S0 = study(structuredClone(T0), C), G0 = graphOf(T0, C, state0), G1 = graphOf(T, C, state), A = soundsOf(G0, T0), B = new Map(soundsOf(G1, T0).map((s) => [s.id, s])), place = (id) => G0.D[id]?.end || id, plain = structuredClone(T); plain.links = plain.links.filter(Boolean); for (const id of off) delete plain.devices[id]; plain.flows = [];
  const lines = [], twice = []; for (const s of A) { const now = off.has(s.dev) ? null : B.get(s.id); if (now?.twice.some((x) => !s.twice.includes(x))) twice.push({ id: s.id, dev: s.dev, n: s.n, by: s.by, name: s.name }); }
  for (const s of A) { const now = off.has(s.dev) ? null : B.get(s.id), was = [...s.ends.keys()], will = now ? [...now.ends.keys()] : [], lost = was.filter((x) => !will.includes(x)), more = will.filter((x) => !was.includes(x)); if (!lost.length && !more.length && (now?.blind || []).join() === s.blind.join()) continue; lines.push({ id: s.id, dev: s.dev, n: s.n, by: s.by, name: s.name, ...(s.all && { all: true }), was: was.map(place), will: will.map(place), lost: lost.map(place), more: more.map(place), ...(now?.blind.length && !will.length && { blind: now.blind }), why: now ? uniq(now.stops.map((x) => x.why)).slice(0, 2) : off.has(s.dev) ? ['off'] : [] }); }
  for (const [id, s] of B) if (!off.has(s.dev) && !A.some((x) => x.id === id) && s.ends.size) lines.push({ id, dev: s.dev, n: s.n, by: s.by, name: s.name, was: [], will: [...s.ends.keys()].map(place), lost: [], more: [...s.ends.keys()].map(place), why: [] });
  const old = new Set(S0.wrong), was = new Set(circlesOf(G0).map(String)), spare = list(T0.links).map((l, i) => ({ l, i })).filter(({ l, i }) => l?.spare && !off.has(l.from) && !off.has(l.to) && !changes.some((x) => x.what === 'spare' && x.link === i)).map(({ l, i }) => ({ link: i, from: l.from, to: place(l.to), by: C.kinds[l.by]?.name || l.by }));
  return { lines, lost: lines.filter((l) => l.lost.length).length, total: A.length, twice, off: [...off], wrong: study(plain, C).wrong.filter((w) => !old.has(w)), circles: circlesOf(G1).filter((x) => !was.has(String(x))), spare, view: viewOf({ ...T, links: T.links.map((l) => l || {}) }, C, state) };
}
