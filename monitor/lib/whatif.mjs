// whatif.mjs: the draft of “Connections”. A draft is a list of changes over the state as it is now (or as it was last seen). They are put on a copy, and the copy goes through
// exactly the same functions that draw the real picture (patchOf, loopsIn, earsOf). So everything the picture learns, the draft knows too, and it can never lag behind.
// Pure calculation: nothing here can reach a device.
import { patchOf, macHeard } from './patch.mjs'; import { heardOn } from './loops.mjs'; import { earsOf } from './ears.mjs'; import { mixName } from './record.mjs'; import { SOURCE_NAME, mainLink } from './sound.mjs';
const NAME = { r24: '24R', c32: 'SL32' }, SRC = ['analog', 'avb', 'usb', 'sd'];
const MAX = { analog: { r24: 24, c32: 32 }, avb: { r24: 64, c32: 64 }, usb: { r24: 64, c32: 64 }, sd: { r24: 32, c32: 32 } };
const int = (v, lo, hi) => { const x = Number(v); if (v === '' || v === null || !Number.isInteger(x) || x < lo || x > hi) throw new Error(`The number has to be from ${lo} to ${hi}.`); return x; };
const port = (bus, n) => (bus === 'usb' ? { usb: int(n, 1, 64) } : bus === 'mac' ? { mac: int(n, 1, 2) } : { avb: int(n, 1, 24) });
const need = (m, name) => { if (!m || m.error) throw new Error(`I have not seen ${name} yet, so I cannot work it out.`); return m; };

// Everything that can be changed in a draft. row = the place in the picture, what = which of its settings.
//   r24-5 / c32-7   in {src,to} · send {to: analog|digital} · spare {to} (32 only) · ear {ear,on} (24R only)
//   avb-3           from {to}   what the 24R puts on its AVB number (0 = nothing)
//   o32-3 / u32-3   from {to}   what the 32 puts on its AVB / USB number
//   sr-5            in / out {leg, bus: avb|usb|none, to}
//   ret-1           in {src,to}
//   m24-1           in {left,right} or {own: true}
//   s1i-3 / s1o-3   port {leg, bus: avb|usb|mac|none, to}
export function applyChanges(seen, list) {
  if (!Array.isArray(list) || list.length > 128) throw new Error('There are no changes to work out.');
  const N = structuredClone({ c32: seen.c32 || null, r24: seen.r24 || null, sr: seen.sr || null, song: seen.song || null });
  for (const x of list) {
    const [, kind, no] = /^(r24|c32|avb|o32|u32|sr|ret|m24|s1i|s1o)-(\d{1,3})$/.exec(x?.row || '') || []; if (!kind) throw new Error('Unknown change.'); const n = +no;
    if (kind === 'r24' || kind === 'c32') { const c = need(N[kind], NAME[kind]).channels[n - 1]; if (!c) throw new Error('There is no such channel.');
      if (x.what === 'in') { if (!SRC.includes(x.src)) throw new Error('Unknown input.'); c.src = x.src; c[x.src] = int(x.to, 0, MAX[x.src][kind]); }
      else if (x.what === 'send') { if (!['analog', 'digital'].includes(x.to)) throw new Error('Unknown change.'); c.send = x.to; }
      else if (x.what === 'spare' && kind === 'c32') c.avb = int(x.to, 0, 64);
      else if (x.what === 'ear' && kind === 'r24') { const e = earsOf({ r24: N.r24 }).find((y) => y.n === Number(x.ear)) || N.r24.aux.find((a) => a.n === Number(x.ear)); if (!e) throw new Error('There is no such IEM.'); c.sends = { ...c.sends }; c.aux = [...(c.aux || [])].filter((a) => a !== e.n); if (x.on) { c.sends[e.n] ||= 0.7; c.aux.push(e.n); } else delete c.sends[e.n]; }
      else throw new Error('Unknown change.'); }
    else if (kind === 'avb') need(N.r24, '24R').avbSend[int(n, 1, 64)] = int(x.to, 0, 65);
    else if (kind === 'o32') need(N.c32, 'SL32').avbSend[int(n, 1, 64)] = int(x.to, 0, 65);
    else if (kind === 'u32') { const c = need(N.c32, 'SL32'); (c.usbSend ??= {})[int(n, 1, 64)] = int(x.to, 0, 65); }
    else if (kind === 'sr') { need(N.sr, 'SuperRack'); let r = N.sr.racks.find((y) => y.rack === n); if (!r) { r = { rack: int(n, 1, 128), name: `Rack ${n}`, in: [], out: [], plugins: [] }; N.sr.racks.push(r); } if (!['in', 'out'].includes(x.what)) throw new Error('Unknown change.'); const leg = int(x.leg ?? 0, 0, 1); r[x.what] = [...r[x.what].filter((y) => (y.leg || 0) !== leg), ...(x.bus === 'none' ? [] : [{ ...port(x.bus, x.to), leg }])].sort((a, b) => a.leg - b.leg); }
    else if (kind === 'ret') { const r = need(N.c32, 'SL32').returns.find((y) => y.n === n); if (!r || !['analog', 'avb', 'usb'].includes(x.src)) throw new Error('There is no such input.'); r.src = x.src; if (x.src !== 'analog') { r[x.src] = int(x.to, 0, 64); if (x.src === 'usb' && r.usb2 !== undefined) r.usb2 = r.usb ? Math.min(64, r.usb + 1) : 0; } }
    else if (kind === 'm24') { const m = need(N.r24, '24R').main; if (!m) throw new Error('I do not see Main on the 24R.'); if (x.own) m.external = false; else { m.external = true; m.avbIn = [int(x.left, 1, 64), int(x.right, 1, 64)]; } }
    else { const s = (kind === 's1i' ? need(N.song, 'a Studio One song').ins : need(N.song, 'a Studio One song').outs).find((y) => y.n === n); if (!s) throw new Error('There is no such input or output.'); const leg = x.leg ?? s.ports[0]?.leg ?? 'L'; s.ports = [...s.ports.filter((p) => p.leg !== leg), ...(x.bus === 'none' ? [] : [{ leg, ...port(x.bus, x.to) }])]; }
  }
  return N;
}

// ---- what is heard at a place: which sounds arrive there, and which racks they pass. Followed back over the numbers, exactly as the devices listen to each other.
function listener(N) {
  const racks = (!N.sr?.error && N.sr?.racks) || [], memo = new Map(), none = { ids: [], via: [] };
  const join = (list) => ({ ids: [...new Set(list.flatMap((x) => x.ids))], via: [...new Set(list.flatMap((x) => x.via))], ...(list.some((x) => x.dark) && { dark: list.find((x) => x.dark).dark }) });
  const at = (id, make) => { if (memo.has(id)) return memo.get(id) || { ids: ['closed loop'], via: [] }; memo.set(id, null); const v = make(); memo.set(id, v); return v; };
  const channel = (k, n) => at(`${k}-${n}`, () => { const m = N[k], c = m?.channels[n - 1]; if (!c) return none; const no = c[c.src]; if (!no) return none; if (c.src === 'analog') return { ids: [`${k === 'r24' ? 'a24' : 'a32'}-${no}`], via: [] }; if (c.src === 'sd') return { ids: [`sd-${no}`], via: [] }; return c.src === 'usb' ? usb(k, no) : avb(k, no); });
  const sent = (k, v) => { const m = N[k]; if (!v) return none; if (v > 32) return { ids: [v === 64 || v === 65 ? `main-${k}` : `mix-${k}-${v}`], via: [] }; const c = m.channels[v - 1]; if (!c) return none; return c.send === 'analog' && c.src !== 'analog' ? (c.analog ? { ids: [`${k === 'r24' ? 'a24' : 'a32'}-${c.analog}`], via: [] } : none) : channel(k, v); };
  const avb = (k, n) => { const h = heardOn(N[k], k === 'c32' ? 'r24' : 'c32', n); if (h.who === 'mac') return fromMac('avb', h.n); if (h.who === '') return none; if (h.who !== 'r24' && h.who !== 'c32') return { ids: [`other-${h.who}`], via: [] }; if (!N[h.who]) return { ...none, dark: NAME[h.who] }; return sent(h.who, N[h.who].avbSend[h.n]); };
  const usb = (k, n) => (k === 'r24' ? { ids: [`usb24-${n}`], via: [] } : fromMac('usb', n));
  const fromMac = (bus, n) => { const from = racks.flatMap((r) => r.out.filter((x) => x[bus] === n).map((x) => rackAt(r, x.leg))), songs = (N.song?.outs || []).filter((o) => o.ports.some((p) => p[bus] === n)).map((o) => ({ ids: [`s1o-${o.n}`], via: [] })); return from.length || songs.length ? join([...from, ...songs]) : !N.sr || N.sr.error ? { ...none, dark: 'SuperRack' } : none; };
  const rackAt = (r, leg) => { const x = r.in.find((y) => (y.leg || 0) === (leg || 0)) || r.in[0], s = !x ? none : x.avb ? (N.r24 ? sent('r24', N.r24.avbSend[x.avb]) : { ...none, dark: '24R' }) : x.usb ? (N.c32 ? sent('c32', N.c32.usbSend?.[x.usb]) : { ...none, dark: 'SL32' }) : none; return { ...s, via: [...s.via, r.rack] }; };
  return { channel, avb: (k, n) => avb(k, n), rack: (n) => { const r = racks.find((y) => y.rack === n); return r ? join(r.in.length ? r.in.map((x) => rackAt(r, x.leg)) : [none]) : none; },
    ret: (r) => (r.src === 'analog' ? { ids: [`ret-${r.n}`], via: [] } : r.src === 'usb' ? join([usb('c32', r.usb), ...(r.usb2 ? [usb('c32', r.usb2)] : [])]) : avb('c32', r.avb)),
    song: (ports) => join(ports.map((p) => (p.avb ? (N.r24 ? sent('r24', N.r24.avbSend[p.avb]) : { ...none, dark: '24R' }) : p.usb ? (N.c32 ? sent('c32', N.c32.usbSend?.[p.usb]) : { ...none, dark: 'SL32' }) : { ids: [`mac-${p.mac}`], via: [] }))) };
}

// ---- the difference, told by who hears it
export function whatIf(seen, list) {
  const N = applyChanges(seen, list), P0 = patchOf(seen), P1 = patchOf(N); if (!P0) throw new Error('I have not seen any console yet.');
  const names = {}; for (const c of [...(P0.cols || [])]) for (const g of c.groups) for (const r of g.rows) names[r.id] = r.name; const A = listener(seen), B = listener(N);
  const one = (id) => { const [k, n, v] = id.split('-'); return k === 'a24' || k === 'a32' ? `${names[id] ? `“${names[id]}”` : 'the sound'} from input ${n} on ${k === 'a24' ? '24R' : 'SL32'}` : k === 's1o' ? `Studio One, output “${N.song.outs.find((o) => o.n === +n)?.name || n}”` : k === 'main' ? `Main on ${NAME[n]}` : k === 'mix' ? `mix “${mixName(N[n], +v)}” on ${NAME[n]}` : k === 'sd' ? `SD ${n}` : k === 'mac' ? 'the microphone of the iMac' : k === 'usb24' ? `USB ${n} on the 24R` : k === 'ret' ? 'the analog input' : id === 'closed loop' ? 'its own output' : n || id; };
  const say = (s) => (s.dark && !s.ids.length ? `not known: I have not seen ${s.dark} yet` : !s.ids.length ? 'nothing' : `${s.ids.slice(0, 3).map(one).join(' + ')}${s.ids.length > 3 ? ` and ${s.ids.length - 3} more` : ''}${s.via.length ? `, through ${s.via.length === 1 ? `rack ${s.via[0]}` : `racks ${s.via.slice(0, 3).join(', ')}`}` : ''}`);
  const same = (x, y) => JSON.stringify([[...x.ids].sort(), [...x.via].sort(), x.dark]) === JSON.stringify([[...y.ids].sort(), [...y.via].sort(), y.dark]), gone = (x, y) => x.ids.length > 0 && !y.ids.length && !y.dark, took = new Map(), line = (row, who, x, y, more = {}) => { const l = { row, who, from: say(x), to: say(y), ...(gone(x, y) && { bad: true }), ...more }; took.set(l, [x, y]); return l; };
  // Not only “nothing arrives here”: a sound that was heard somewhere and will not be heard there any more is lost, even when another one takes its place. And one that arrives twice is said too.
  const lost = new Map(), twice = new Set(), short = (id) => { const [k, n] = id.split('-'); return names[id] ? `“${names[id]}”` : /^a(24|32)$/.test(k) ? `input ${n} on ${k === 'a24' ? '24R' : 'SL32'}` : one(id); }, tell = (l, text) => { l.note = l.note ? `${l.note}. ${text}` : text; };
  const count = (list) => { const m = new Map(); for (const s of list) for (const id of new Set(s.ids)) m.set(id, (m.get(id) || 0) + 1); return m; };
  const weigh = (lines, before, after, place, here) => { const a = count(before), b = count(after); for (const id of a.keys()) if (!b.has(id)) { const l = lines.find((q) => took.get(q)?.[0].ids.includes(id)); (lost.get(id) || lost.set(id, []).get(id)).push(place); if (!l) lines.push({ row: '', who: short(id), from: `${here} is heard`, to: `${here} will no longer be heard`, bad: true }); else { l.bad = true; if (took.get(l)[1].ids.length) tell(l, `${short(id)} will no longer be heard ${here}`); } } for (const [id, n] of b) if (n > 1 && n > (a.get(id) || 0)) { twice.add(id); const l = lines.find((q) => took.get(q)?.[1].ids.includes(id)); if (l) { l.twice = true; tell(l, `${short(id)} will be heard ${n === 2 ? 'two' : n} times ${here}`); } } };
  const groups = [], put = (id, title, lines) => { if (lines.length) groups.push({ id, title, lines }); }, diff = { r24: new Map(), c32: new Map() };
  for (const k of ['r24', 'c32']) for (const c of N[k]?.channels || []) { const x = A.channel(k, c.n), y = B.channel(k, c.n); if (!same(x, y)) diff[k].set(c.n, [x, y]); }

  // The hall: the channels of the 32 that reach its Main, and the way from there to the speakers
  const hall = [], rest = [], main = (P) => P?.main?.ch || {}, inMain = (n) => n in main(P0) || n in main(P1);
  // The Main of the 24R has two sides, and each listens on its own: one lost side is not the whole hall, and two sides that change places are a change too.
  const SIDE = ['the left', 'the right'], legs = (S) => (!S.r24?.main?.external || !S.c32 ? [0, 0] : S.r24.main.avbIn.map((n) => { const h = heardOn(S.r24, 'c32', n), v = h.who === 'c32' ? S.c32.avbSend[h.n] : 0; return v === 64 || v === 65 ? v : 0; })), g0 = legs(seen), g1 = legs(N), ways = (S) => (S.r24?.main?.external ? `left from AVB ${S.r24.main.avbIn[0]}, right from AVB ${S.r24.main.avbIn[1]}` : 'its own mix on the 24R');
  if (seen.c32 && seen.r24?.main && g0.join() !== g1.join()) { const off = [0, 1].filter((k) => g0[k] && !g1[k]), on = [0, 1].filter((k) => !g0[k] && g1[k]); if (off.length === 2) hall.push({ row: 'm24-1', who: 'Main', from: 'the whole mix of the SL32', to: 'there will be nothing from the SL32 in the speakers', bad: true }); else if (on.length === 2) hall.push({ row: 'm24-1', who: 'Main', from: 'it did not take the SL32', to: 'the whole mix of the SL32' }); else if (off.length || on.length) hall.push({ row: 'm24-1', who: 'Main', from: ways(seen), to: [...off.map((k) => `${SIDE[k]} side will no longer take Main of the SL32`), ...on.map((k) => `${SIDE[k]} side will take Main of the SL32 again`)].join('; '), ...(off.length && { bad: true }) }); else hall.push({ row: 'm24-1', who: 'Main', from: ways(seen), to: ways(N), note: g1[0] === g1[1] ? 'both sides will play the same' : 'left and right change places' }); }
  for (const [n, [x, y]] of diff.c32) { const c = N.c32.channels[n - 1], l = line(`c32-${n}`, c.name || `channel ${n}`, x, y, { n, ...(c.mute ? { note: 'it is muted now' } : !(c.fader > 0) && { note: 'its fader is down now' }) }); (inMain(n) ? hall : rest).push(l); }
  for (const r of N.c32?.returns || []) { const o = seen.c32.returns.find((z) => z.n === r.n), x = A.ret(o), y = B.ret(r); if (!same(x, y)) (r.toMain ? hall : rest).push(line(`ret-${r.n}`, r.name || `stereo input ${r.n}`, x, y, r.mute ? { note: 'it is muted now' } : {})); }
  const inHall = (S, P, L) => (S.c32 ? [...S.c32.channels.filter((c) => c.n in main(P)).map((c) => L.channel('c32', c.n)), ...(S.c32.returns || []).filter((r) => r.toMain).map((r) => L.ret(r))] : []); weigh(hall, inHall(seen, P0, A), inHall(N, P1, B), 'the hall', 'in the hall'); put('hall', 'Hall', hall);

  // In the ears: whose mix, and what of it
  const ears0 = new Map(earsOf({ r24: seen.r24 }).map((e) => [e.n, e])), ears1 = new Map(earsOf({ r24: N.r24 }).map((e) => [e.n, e])), iem = [];
  for (const n of new Set([...ears0.keys(), ...ears1.keys()])) { const mine = iem.length, a = new Set((ears0.get(n)?.rows || []).map((r) => r.n)), b = new Set((ears1.get(n)?.rows || []).map((r) => r.n)), who = (ears1.get(n) || ears0.get(n)).who; for (const c of new Set([...a, ...b])) { const ch = N.r24.channels[c - 1], name = ch.name || `channel ${c}`; if (!b.has(c)) iem.push({ row: `ear-${n}`, who, from: `hears ${name}`, to: `will not hear ${name}`, bad: true }); else if (!a.has(c)) iem.push({ row: `ear-${n}`, who, from: `does not hear ${name}`, to: `will hear ${name}` }); else if (diff.r24.has(c)) iem.push(line(`ear-${n}`, who, ...diff.r24.get(c), { ch: c, name })); }
    const own = iem.splice(mine), had = [...a].filter((c) => b.has(c)), takes = (L, set) => set.map((c) => L.channel('r24', c)); weigh(own, takes(A, had), takes(B, [...b]), `IEM of ${who}`, 'here'); iem.push(...own); } // a channel that somebody takes out of the mix is said by its own line
  put('iem', 'IEM', iem);

  // Every other mix, such as the one for the stream
  const live = new Map(), mixes = (P, id) => (P?.cols.flatMap((c) => c.groups.flatMap((g) => g.rows)).find((r) => r.id === id)?.ends || []).filter((x) => !['Main', 'IEM', 'recording'].includes(x));
  for (const k of ['c32', 'r24']) for (const [n, [x, y]] of diff[k]) for (const m of new Set([...mixes(P0, `${k}-${n}`), ...mixes(P1, `${k}-${n}`)])) live.set(`${m}|${k}-${n}`, line(`${k}-${n}`, m, x, y, { name: N[k].channels[n - 1].name }));
  put('live', 'Other mixes', [...live.values()]);

  // The recording: every input of the song, with the tracks that take it
  const rec = []; for (const i of N.song?.ins || []) { const o = seen.song.ins.find((z) => z.n === i.n), x = A.song(o.ports), y = B.song(i.ports); if (same(x, y)) continue; const T = (N.song.tracks || []).filter((t) => t.in === i.n).map((t) => t.name).filter(Boolean); rec.push(line(`s1i-${i.n}`, T.length ? T.join(', ') : i.name, x, y, T.length ? { note: `input “${i.name}”` } : { note: 'no track records it' })); }
  const taped = (S, L) => (S.song?.ins || []).filter((i) => (S.song.tracks || []).some((t) => t.in === i.n)).map((i) => L.song(i.ports)); weigh(rec, taped(seen, A), taped(N, B), 'the recording', 'in the recording'); put('rec', 'Recording', rec);
  put('rest', 'Other channels', [...rest, ...[...diff.r24].filter(([n]) => ![...iem].some((l) => l.ch === n) && ![...diff.c32.values()].length && ![...live.values()].some((l) => l.row === `r24-${n}`)).map(([n, [x, y]]) => line(`r24-${n}`, `24R, ${N.r24.channels[n - 1].name || `channel ${n}`}`, x, y))]);

  // The reserve straight from the 24R, and a sound that would come back to itself
  const spare = []; if (N.c32 && N.r24) for (const c of N.c32.channels) { const o = seen.c32.channels[c.n - 1]; if (o.src === 'avb') continue; if (c.src === 'avb') { if (o.avb && o.avb !== c.avb) spare.push({ row: `c32-${c.n}`, who: c.name || `channel ${c.n}`, from: `AVB ${o.avb}: ${say(A.avb('c32', o.avb))}`, to: `the number is already ${c.avb || 'empty'}, and it is an input, not a backup` }); continue; } const x = o.avb ? A.avb('c32', o.avb) : { ids: [], via: [] }, y = c.avb ? B.avb('c32', c.avb) : { ids: [], via: [] }; if (!same(x, y)) spare.push(line(`c32-${c.n}`, c.name || `channel ${c.n}`, x, y)); }
  put('spare', 'Backup over AVB, if the Mac stops', spare);
  const was = new Set((P0.loops || []).map((l) => l.text)), will = new Set((P1.loops || []).map((l) => l.text)), loop = [...(P1.loops || []).filter((l) => !was.has(l.text)).map((l) => ({ row: l.ids[0], who: 'The sound will come back into itself', from: '', to: l.text, bad: true })), ...(P0.loops || []).filter((l) => !will.has(l.text)).map((l) => ({ row: l.ids[0], who: 'The loop disappears', from: l.text, to: '' }))];
  put('loop', 'Loop', loop);

  // Marks on the picture, and where a person would do it. The program itself does nothing.
  const chg = {}, steps = list.map((x) => { const { text, from, to } = sayChange(seen, N, x), rows = x.row; (chg[rows] ??= []).push(`Draft, ${text}: now ${from}, will become ${to}`); return { row: x.row, text, from, to, how: how(x), ...(from === to && { same: true }) }; });
  return { patch: { ...P1, chg }, steps, groups, bad: groups.flatMap((g) => g.lines).filter((l) => l.bad).length, n: groups.reduce((s, g) => s + g.lines.length, 0), lost: [...lost].map(([id, at]) => ({ name: short(id), at })), twice: [...twice].map(short) };
}

const sentTo = (m, v) => (!v ? 'nothing' : v <= 32 ? `channel ${v}${m.channels[v - 1]?.name ? ` “${m.channels[v - 1].name}”` : ''}` : mixName(m, v)), ports = (l) => l.map((p) => (p.avb ? `AVB ${p.avb}` : p.usb ? `USB ${p.usb}` : 'iMac')).join(' + ') || 'nothing';
// One change in words: what it is, how it is now, how it would be.
export function sayChange(S, N, x) {
  const [kind, no] = x.row.split('-'), n = +no, both = (text, f) => ({ text, from: S && f(S) !== undefined ? f(S) : '–', to: f(N) });
  if (kind === 'r24' || kind === 'c32') { const who = `channel ${n}${N[kind].channels[n - 1].name ? ` “${N[kind].channels[n - 1].name}”` : ''} on ${NAME[kind]}`, c = (M) => M[kind].channels[n - 1];
    if (x.what === 'in') return both(`${who}, input`, (M) => `${SOURCE_NAME[c(M).src]} ${c(M)[c(M).src] || '–'}`); if (x.what === 'send') return both(`${who}, what it sends on`, (M) => (c(M).send === 'analog' ? 'its analog input' : 'the sound that plays')); if (x.what === 'spare') return both(`${who}, backup`, (M) => `AVB ${c(M).avb || '–'}`);
    const e = N.r24.aux.find((a) => a.n === Number(x.ear)); return both(`${who} in ${e.name}`, (M) => (c(M).sends?.[e.n] ? 'goes in' : 'does not go in')); }
  if (kind === 'avb') return both(`output AVB ${n} of the 24R`, (M) => sentTo(M.r24, M.r24.avbSend[n])); if (kind === 'o32') return both(`output AVB ${n} of the SL32`, (M) => sentTo(M.c32, M.c32.avbSend[n])); if (kind === 'u32') return both(`output USB ${n} of the SL32`, (M) => sentTo(M.c32, M.c32.usbSend?.[n]));
  if (kind === 'sr') { const r = (M) => M.sr.racks.find((y) => y.rack === n); return both(`rack ${n} “${r(N).name}”, ${x.what === 'in' ? 'input' : 'output'}`, (M) => ports(r(M)?.[x.what] || [])); }
  if (kind === 'ret') { const r = (M) => M.c32.returns.find((y) => y.n === n); return both(`${r(N).name || `stereo input ${n}`}, input`, (M) => `${SOURCE_NAME[r(M).src]}${r(M).src === 'analog' ? '' : ` ${r(M)[r(M).src]}`}`); }
  if (kind === 'm24') return both('Main on the 24R takes', (M) => (M.r24.main.external ? `AVB ${M.r24.main.avbIn.join('/')}` : 'its own mix'));
  const s = (M) => (kind === 's1i' ? M.song.ins : M.song.outs).find((y) => y.n === n); return both(`Studio One, ${kind === 's1i' ? 'input' : 'output'} “${s(N).name}”`, (M) => ports(s(M).ports));
}
// Where a person does it. Menu names from the manuals: Home > Digital Patching on the console, Settings > Digital Patching in UC Surface.
function how(x) {
  const kind = x.row.split('-')[0], on = { r24: 'On the 24R (UC Surface)', c32: 'On the SL32' }[kind];
  if (on) return x.what === 'ear' ? 'On the 24R (UC Surface or QMix-UC): the mix of the person, the level of this channel' : x.what === 'send' ? `${on}: Digital Patching, “Digital Send Source” of the channel` : x.what === 'spare' ? 'On the SL32: Digital Patching, inputs from the network. The kind of the input is not touched' : `${on}: Digital Patching. First the number, then the kind of the input (Input Source)`;
  return { avb: 'On the 24R (UC Surface): Digital Patching, outputs to AVB', o32: 'On the SL32: Digital Patching, outputs to AVB', u32: 'On the SL32: Digital Patching, outputs to USB', sr: 'In SuperRack: the frame of the rack, the field for the input or the output', ret: 'On the SL32: Digital Patching, the stereo inputs', m24: 'On the 24R: where Main takes its sound. Only with the amplifiers off', s1i: 'In Studio One: Song Setup, Audio I/O Setup, Inputs', s1o: 'In Studio One: Song Setup, Audio I/O Setup, Outputs' }[kind];
}
// Quick example from the old draft: what is heard if every channel of the 32 that listens to SuperRack goes to the network (the Mac has failed).
export const allToNetwork = (c32) => (c32?.channels || []).filter((c) => c.src === 'usb').map((c) => ({ row: `c32-${c.n}`, what: 'in', src: 'avb', to: c.avb || 0 }));
export { macHeard };
