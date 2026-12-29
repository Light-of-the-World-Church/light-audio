// topology.mjs: one sound system as a list: which devices there are, what connects them, by which road each sound goes. The list is topology.json of each building,
// what is known about a kind of device is its card in devices/. Pure: takes the list and the cards, gives back what follows from them. Nothing here asks a device.
import fs from 'node:fs'; import path from 'node:path';
export const DEVICES = path.join(import.meta.dirname, '../devices');
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
// Which list the program works with: the own one beside site.json, or the example. A file that cannot be read is said, never guessed around.
export const MINE = process.env.AUDIOSYSTEM_TOPOLOGY || path.join(import.meta.dirname, '../../topology.json'), EXAMPLE = path.join(import.meta.dirname, '../topology.example.json');
export function openTopology({ example = false } = {}) { if (!example && fs.existsSync(MINE)) try { return { T: json(MINE), own: true, bad: null }; } catch (e) { return { T: { devices: {} }, own: true, bad: e.message }; } return { T: json(EXAMPLE), own: false, bad: null }; }
export function loadCards(dir = DEVICES) { const cards = {}; for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json') && x !== 'links.json')) cards[f.slice(0, -5)] = json(path.join(dir, f)); return { cards, kinds: json(path.join(dir, 'links.json')) }; }
// "1-24" -> [1, 24], "7" -> [7, 7], nothing -> null (not said), anything else -> undefined (a mistake)
export function range(s) { if (s === undefined || s === null || s === '') return null; const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(String(s).trim()); if (!m) return undefined; const a = +m[1], b = +(m[2] ?? m[1]); return a >= 1 && b >= a ? [a, b] : undefined; }
const span = (r) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`), size = (r) => r[1] - r[0] + 1, meet = (a, b) => a[0] <= b[1] && b[0] <= a[1], list = (x) => (Array.isArray(x) ? x : []), isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
// The channels of an aggregate device stand one part after the other: AVB 1–24 first, so USB 1 is number 25.
export function joined(parts) { let i = 0, o = 0; return list(parts).map((p) => { const x = { by: p.by, in: p.in ? [i + 1, i + p.in] : null, out: p.out ? [o + 1, o + p.out] : null }; i += p.in || 0; o += p.out || 0; return x; }); }
const SAYS = { tried: 'this program can read it. It was tried on ours, not on yours', described: 'others have described how it is read. Nobody here has tried', idea: 'nobody here knows how to read it yet', written: 'there is a reader, written from the description. Nobody has tried it on a real one', closed: 'it is not read. The screen says “I do not know”', here: 'this program reads it', none: 'it has no card yet' };

// What happens inside a device, when a person has written it: "straight" (what comes in as number 5 leaves as number 5), or a list of
//   { "from": "analog 1-16", "to": "mix Main" }   { "from": "mix Main", "to": "analog 1-2" }   { "from": "avb 11-12", "to": "mix Main", "ch": "none" }
// ch = the channels through which it goes. Not said: the same numbers as in “from”. "none": it goes past the channels.
const place = (s) => { if (s === undefined || s === null || s === '') return null; const m = /^mix\s+(\S.*)$/i.exec(String(s).trim()); if (m) return { mix: m[1].slice(0, 60) }; const p = /^([a-z][\w-]*)\s+(\S.*)$/i.exec(String(s).trim()), r = p && range(p[2]); return r ? { by: p[1].toLowerCase(), r } : undefined; };
export function insideOf(D, id, links) {
  const d = D[id], out = [], wrong = [], bad = (t) => wrong.push(`“${id}”, inside: ${t}`); if (d?.inside === undefined) return { list: out, wrong };
  if (d.inside === 'straight') { for (const l of links) { if (!isObject(l)) continue; const i = l.to === id && range(l.in), o = l.from === id && !l.mix && range(l.out); if (i) out.push({ from: { by: l.by, r: i }, to: null, ch: i }); if (o) out.push({ from: null, to: { by: l.by, r: o }, ch: o }); } return { list: out, wrong }; }
  if (!Array.isArray(d.inside)) { bad('write “straight” or a list.'); return { list: out, wrong }; } const takes = new Map();
  for (const x of d.inside) { const from = place(x?.from), to = place(x?.to); if (from === undefined || to === undefined || (!from && !to)) { bad(`“from” and “to” are written like “usb 1-24” or “mix Main”, not “${x?.from ?? ''}” and “${x?.to ?? ''}”.`); continue; }
    if (from?.mix && to?.mix) { bad('one mix into another cannot be written yet.'); continue; } const none = String(x.ch ?? '').toLowerCase() === 'none', said = none ? null : range(x.ch); if (said === undefined) { bad('“ch” is written like “1-24”, or “none”.'); continue; }
    const ch = from?.mix || none ? null : said || from?.r || to?.r || null; if (!ch && !none && !from?.mix) { bad('which channels go there? Write “ch”.'); continue; } const many = [from?.r, to?.r, ch].filter(Boolean).map(size); if (many.some((n) => n !== many[0])) { bad(`${many[0]} channels cannot become ${many.find((n) => n !== many[0])}.`); continue; }
    if (from?.by && ch) for (let i = 0; i < size(ch); i++) { const n = ch[0] + i, me = `${from.by} ${from.r[0] + i}`, was = takes.get(n); if (was && was !== me) { bad(`channel ${n} would take both ${was} and ${me}. If one of them goes past the channels, write “ch”: “none”.`); break; } takes.set(n, me); } out.push({ from, to, ch }); }
  return { list: out, wrong };
}

// The channels of one connection in words: what leaves, and what arrives if it is another number.
export const channelsOf = (l) => (l.out && l.in && l.out !== l.in ? `${l.out} → ${l.in}` : l.out || (l.in ? `→ ${l.in}` : ''));

export function study(T, { cards, kinds }) {
  const wrong = [], ask = [], work = [], D = isObject(T?.devices) ? T.devices : {}, ids = Object.keys(D), links = list(T?.links).filter(isObject), flows = list(T?.flows).filter(isObject), has = (id) => Object.hasOwn(D, id);
  const card = (id) => (Object.hasOwn(cards, D[id]?.card) ? { ...cards[D[id].card], ...(list(D[id].layers).length && { layers: D[id].layers.map(String) }) } : null), name = (id) => (D[id]?.name || card(id)?.name || D[id]?.end || id), status = (id) => (D[id]?.end ? 'end' : card(id)?.status || 'none');
  if (!ids.length) wrong.push('There are no devices. Begin with “devices”.');
  for (const id of ids) {
    const d = D[id]; if (!isObject(d)) { wrong.push(`“${id}” has to be described in { }.`); D[id] = {}; continue; }
    if (!d.card && !d.end) wrong.push(`“${id}”: write which card it has, or “end” if people hear it there.`);
    if (d.card && !card(id)) work.push(`Make a card for “${d.card}” in devices/. Another card of the same kind is a good beginning.`);
    if (d.on && !has(d.on)) wrong.push(`“${id}” runs on “${d.on}”, but there is no such device.`);
    if (d.names !== undefined && !(Array.isArray(d.names) && d.names.every((x) => typeof x === 'string'))) wrong.push(`“${id}”: “names” is a list of words, the first one for channel 1.`); wrong.push(...insideOf(D, id, links).wrong); if (d.slot !== undefined && !Object.hasOwn(kinds, d.slot)) wrong.push(`“${id}”: “slot” is the kind of connection of the card in the console, for example “usb” or “dante”, not “${d.slot}”.`);
    for (const p of list(d.joined)) if (!Object.hasOwn(kinds, p?.by)) wrong.push(`“${id}”: a joined part has an unknown kind, “${p?.by}”.`);
  }
  // how many channels of one kind a device has. What is written for the own device is stronger than the card; a program has what its computer has
  const ports = (id, side, by) => D[id]?.[side]?.[by] ?? (D[id]?.on && has(D[id].on) ? list(D[D[id].on].joined).filter((p) => p.by === by).reduce((n, p) => n + (p[side] || 0), 0) || undefined : undefined) ?? card(id)?.[side]?.[by];
  const taken = [];
  for (const l of links) {
    const way = `${l.from} → ${l.to}`; for (const x of [l.from, l.to]) if (!has(x)) wrong.push(`${way}: there is no device “${x}”.`); if (!Object.hasOwn(kinds, l.by)) wrong.push(`${way}: “${l.by}” is not a known kind of connection. The known ones are in devices/links.json.`);
    const out = range(l.out), into = range(l.in); if (out === undefined || into === undefined) { wrong.push(`${way}: channels are written like “1-24” or “7”.`); continue; }
    if (out && into && size(out) !== size(into)) wrong.push(`${way}: ${size(out)} channels go out, but ${size(into)} come in.`);
    for (const [id, side, r] of [[l.from, 'out', out], [l.to, 'in', into]]) { const n = has(id) && r ? ports(id, side, l.by) : undefined; if (n !== undefined && r[1] > n) wrong.push(side === 'out' ? `${way}: “${id}” sends ${n} channels by ${kinds[l.by]?.name || l.by}, not ${r[1]}.` : `${way}: “${id}” takes ${n} channels by ${kinds[l.by]?.name || l.by}, not ${r[1]}.`); }
    if (l.mix && has(l.from) && D[l.from].end) wrong.push(`${way}: a mix leaves a device, not a place where people listen.`);
    if (into && !l.spare) { const other = taken.find((t) => t.to === l.to && t.by === l.by && meet(t.r, into)); if (other) wrong.push(`Two sounds enter the same place: ${other.way} and ${way}, ${kinds[l.by]?.name || l.by} ${span([Math.max(other.r[0], into[0]), Math.min(other.r[1], into[1])])}.`); taken.push({ to: l.to, by: l.by, r: into, way }); }
  }
  const roads = flows.map((f) => {
    const goes = list(f.goes), what = f.what || '?', steps = []; if (goes.length < 2) { wrong.push(`“${what}” needs at least two places in “goes”.`); return { what, steps, devices: 0, layers: 0, whole: false }; } let whole = true;
    goes.forEach((id, i) => {
      if (!has(id)) { wrong.push(`“${what}” goes through “${id}”, but there is no such device.`); whole = false; }
      if (i) { const l = links.filter((x) => x.from === goes[i - 1] && x.to === id); if (!l.length) { whole = false; if (has(id) && has(goes[i - 1])) wrong.push(`“${what}”: nothing connects “${goes[i - 1]}” to “${id}”.`); } steps.push({ link: l.map((x) => ({ by: x.by, name: kinds[x.by]?.name || x.by, out: x.out || null, in: x.in || null })) }); }
      steps.push({ id, name: name(id), status: status(id), layers: card(id)?.layers || [], end: !!D[id]?.end });
    });
    const last = goes.at(-1); if (has(last) && !D[last].end && card(last)?.kind !== 'recorder') ask.push(`Where does “${what}” end? “${last}” is neither a place where people hear it (“end”) nor a program that records.`);
    const at = steps.filter((s) => s.id && !s.end); return { what, steps, whole, devices: new Set(at.map((s) => s.id)).size, layers: at.reduce((n, s) => n + s.layers.length, 0) };
  });
  for (const q of list(T?.questions)) if (typeof q === 'string') ask.push(q);
  if (ids.length && !flows.length) ask.push('Which sounds are there and by which road do they go? Write them in “flows”.');
  // In the middle of a road, with numbers on both sides, and nobody has said which number becomes which: only a reader or a person can know.
  for (const id of ids) if (!D[id].end && D[id].inside === undefined && !['tried', 'written'].includes(status(id)) && links.some((l) => l.to === id && range(l.in)) && links.some((l) => l.from === id && range(l.out) && !l.mix)) ask.push(`What happens inside “${id}”: which input leaves by which output? Write it in “inside”.`);
  const through = (id) => flows.filter((f) => list(f.goes).some((x) => x === id || D[x]?.on === id)).map((f) => f.what || '?'), devices = ids.filter((id) => !D[id].end);
  for (const id of ids) if (flows.length && !through(id).length) ask.push(`No sound goes through “${id}”. Is a road missing, or is it not used?`);
  const stops = devices.map((id) => ({ id, name: name(id), what: through(id) })).filter((x) => x.what.length).sort((a, b) => b.what.length - a.what.length);
  const computers = devices.filter((id) => list(D[id].joined).length).map((id) => { const parts = joined(D[id].joined), sum = (s) => parts.reduce((n, p) => Math.max(n, p[s]?.[1] || 0), 0); return { id, name: name(id), parts, in: sum('in'), out: sum('out') }; }).filter((c) => c.in || c.out);
  const clocks = [...new Set(links.map((l) => l.by))].filter((k) => kinds[k]?.clock).map((k) => kinds[k].name); if (clocks.length > 1) ask.push(`There are ${clocks.length} roads with a clock of their own: ${clocks.join(', ')}. Which device gives the clock on each of them?`);
  const read = devices.map((id) => ({ id, name: name(id), status: status(id), says: SAYS[status(id)] || SAYS.none, careful: (card(id)?.kind === 'computer' && list(D[id].joined).length < 2 ? null : card(id)?.careful) || null }));
    const loud = (id) => stops.find((s) => s.id === id)?.what.length || 0; for (const r of read.filter((x) => ['described', 'idea'].includes(x.status)).sort((a, b) => loud(b.id) - loud(a.id))) work.push(r.status === 'idea' ? `Find out how “${r.id}” (${r.name}) can be read. ${card(r.id).way}` : `Write a reader for “${r.id}” (${r.name}). ${card(r.id).way}`); for (const r of read.filter((x) => x.status === 'written')) work.push(`Try the reader of “${r.id}” (${r.name}) with the real device, outside a service, and tell us what was different.`);
  for (const k of new Set(links.map((l) => l.by))) if (['described', 'idea'].includes(kinds[k]?.status) && kinds[k].clock) work.push(`Find out how the network ${kinds[k].name} can be seen. ${kinds[k].way}`);
  return { name: T?.name || '', wrong, ask, work, roads, stops, computers, clocks, read, fits: fits(D, cards) };
}
// The pages were drawn for one arrangement: these five kinds of devices, one of each. Which of them are here, and what is here besides them.
export const PLACES = { r24: 'presonus-studiolive-24r', c32: 'presonus-studiolive-32-series3', mac: 'apple-mac', sr: 'waves-superrack-performer', song: 'presonus-studio-one-5' };
export function fits(D, cards) { const at = {}, more = []; for (const [id, d] of Object.entries(D)) { if (!isObject(d) || d.end || cards[d.card]?.status === 'closed') continue; const p = Object.keys(PLACES).find((k) => PLACES[k] === d.card); if (p && !at[p]) at[p] = id; else more.push(id); } return { at, missing: Object.keys(PLACES).filter((p) => !at[p]), more }; }
// How “Connections”, “Levels” and “Draft” are drawn: null = as for our five devices, 'also' = these five are here and something else besides them, 'only' = some of the five are not here.
export const general = (F, own = true) => (!own ? null : F.missing.length ? 'only' : F.more.length ? 'also' : null);
// How the audio devices are called in the computer and in which order they are joined: a program numbers its channels by that. What an own list does not say is null, and is not checked.
export const OURS = { sr: 'SR3', song: 'StudioOne Inputs', usb: 'StudioLive 32', avb: 'Audio iMac:Ethernet', parts: [{ by: 'avb', in: 24, out: 24 }, { by: 'usb', in: 64, out: 64 }] };
export function namesOf(T, at) { const D = T.devices || {}, parts = list(D[at.mac]?.joined), part = (by) => parts.find((p) => p.by === by)?.name || null; return { sr: D[at.sr]?.device || null, song: D[at.song]?.device || null, usb: part('usb'), avb: part('avb'), parts: parts.length ? parts.map((p) => ({ by: p.by, in: p.in || 0, out: p.out || 0 })) : OURS.parts }; }
// The channel of a joined device, counted from 0, as a channel of the part that it belongs to: 24 -> USB 1.
export function portOf(n, side, parts = OURS.parts) { let from = 0; for (const p of parts) { const many = p[side] || 0; if (n < from + many) return { [p.by]: n - from + 1 }; from += many; } return {}; }

// What the page “Topology” draws: the study of the list, with what is seen of each device and each connection right now.
// own = false: nobody has described another building, so these are the very devices on which it was tried.
// chain = the path from lib/sound.mjs, song = what Studio One says of itself, state = what the readers tell (lib/readers.mjs)
const NODE = { r24: 'r24', c32: 'c32', mac: 'mac', sr: 'sr' };
export function mapOf(T, S, { chain = [], song = null, state = {}, off = false, own = true } = {}) {
  const node = (id) => chain.find((n) => n.id === id), place = Object.fromEntries(Object.entries(S.fits.at).map(([p, id]) => [id, p])), D = T.devices || {};
  const look = (id) => { if (D[id]?.end) return { level: 'rest', say: '' }; if (off) return { level: 'rest', say: '' }; const p = place[id]; if (p === 'song') return song ? { level: 'ok', say: song.recording ? 'recording' : 'open' } : { level: 'unknown', say: '' }; if (p) { const n = node(NODE[p]); return { level: n?.level || 'unknown', say: n?.detail || '' }; } return state[id] ? { ...state[id] } : { level: 'unknown', say: '' }; };
  const cable = (from, to, by) => { const a = place[from], b = place[to], n = a === 'r24' && by === 'avb' && ['mac', 'sr', 'song'].includes(b) ? node('avb') : a === 'sr' && b === 'c32' && by === 'usb' ? node('usb') : a === 'c32' && b === 'r24' ? node('out') : null; return off || !n ? 'unknown' : n.level; };
  const roads = S.roads.map((r) => ({ what: r.what, whole: r.whole, layers: r.layers, steps: r.steps.map((s, i) => (s.link ? { link: s.link, level: s.link.some((l) => cable(r.steps[i - 1].id, r.steps[i + 1].id, l.by) === 'crit') ? 'crit' : 'unknown' } : { id: s.id, name: s.name, end: s.end, ...look(s.id) })) }));
  const devices = S.read.map((r) => ({ ...r, ...(!own && r.status === 'tried' && { says: SAYS.here }), does: D[r.id]?.does || '', on: D[r.id]?.on || null, layers: S.roads.flatMap((x) => x.steps).find((s) => s.id === r.id)?.layers || [], stops: S.stops.find((x) => x.id === r.id)?.what || [], ...look(r.id) }));
  return { name: S.name, wrong: S.wrong, ask: S.ask, work: S.work, computers: S.computers, roads, devices, fits: S.fits };
}
