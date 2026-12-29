// plan.mjs: how the devices are put together, one level above the single channels: which 8 AVB channels a console listens to, what the Mac takes and gives
// over AVB and USB, how macOS joins the two into one device (SR3), and which program uses it. Pure: it only rearranges what was already read.
//   boxes  a device with its rows; a row is a range of channels that goes the same way    lines  from an output row to an input row
import { hearsOf } from './loops.mjs'; import { OURS } from './topology.mjs';
const NAME = { r24: '24R', c32: 'SL32', mac: 'the iMac' }, KIND = { avb: 'AVB', usb: 'USB', mac: 'iMac' };
export const span = (a, b) => (a === b ? `${a}` : `${a}–${b}`);
export const partKind = (uid) => (/^AAA:/.test(uid) ? 'avb' : /StudioLive 32/.test(uid) ? 'usb' : 'mac');

// Neighbouring groups of 8 that come one after another from the same place are one range. g = the group here, send = the group there.
export function ranges(groups) {
  const out = []; for (const x of groups) { const p = out.at(-1); if (p && p.g2 === x.g - 1 && p.who === x.who && (x.who ? p.s2 === x.send - 1 : true) && p.off === x.off) { p.g2 = x.g; p.s2 = x.send; } else out.push({ g1: x.g, g2: x.g, who: x.who, s1: x.send, s2: x.send, off: x.off }); }
  return out.map((r) => ({ ...r, from: r.g1 * 8 - 7, to: r.g2 * 8, ...(r.who && { sfrom: r.s1 * 8 - 7, sto: r.s2 * 8 }) }));
}
// Channel numbers inside a joined device: its parts one after another, inputs and outputs counted apart.
export function layout(agg) { let i = 0, o = 0; return agg.parts.map((p) => { const x = { kind: partKind(p.uid), name: p.name, drift: p.drift, in: p.in ? [i + 1, i + p.in] : null, out: p.out ? [o + 1, o + p.out] : null }; i += p.in; o += p.out; return x; }); }
// The program reads a SuperRack session by position, in the order of the parts in the topology: at us 1-24 = AVB, 25-88 = USB. If the device is put together in another way, every number would be wrong.
export const orderOk = (agg, parts = OURS.parts) => { const now = layout(agg); return parts.every((p, i) => now[i]?.kind === p.by && (agg.parts[i].in || 0) === p.in && (agg.parts[i].out || 0) === p.out) && !now.slice(parts.length).some((x) => x.kind !== 'mac'); };

export function planOf({ r24, c32, sr, song, mac = {}, names = OURS }) {
  if (!r24 && !c32) return null;
  const boxes = [], lines = [], box = (id, col, title, x = {}) => { const b = { id, col, title, rows: [], ...x }; boxes.push(b); return b; }, row = (b, side, kind, from, to, x = {}) => { const r = { id: `${b.id}.${side}.${kind}.${from}`, side, kind, from, to, ...x }; b.rows.push(r); return r; };
  const line = (a, b, kind, n) => a && b && lines.push({ a: a.id, b: b.id, kind, ...(n !== undefined && { n }) });
  // Who listens to whom over AVB, in groups of 8.
  const listens = { r24: hearsOf(r24, 'c32'), c32: hearsOf(c32, 'r24') }, macIn = (mac.streams || []).map((s, i) => ({ g: i + 1, who: s.from || '', send: s.send || 0, live: s.streaming }));
  const hears = { mac: macIn }; for (const id of ['r24', 'c32']) hears[id] = (listens[id] || []).map((h, i) => (h ? { g: i + 1, who: h.who, send: h.send, ...(h.guess && { guess: true }) } : null));
  const joined = (mac.aggs || []).filter((a) => a.parts.some((p) => partKind(p.uid) !== 'mac')), avbPart = joined.flatMap((a) => a.parts).find((p) => partKind(p.uid) === 'avb'), usbPart = joined.flatMap((a) => a.parts).find((p) => partKind(p.uid) === 'usb'), rate = (n) => mac.devices?.find((d) => d.name === n)?.rate;
  const outs = (b, id, max) => { // the outputs of one device: ranges that have the same listeners
    const by = Array.from({ length: max / 8 }, (_, i) => ({ g: i + 1, to: Object.entries(hears).filter(([k, L]) => k !== id && L.some((h) => h?.who === id && h.send === i + 1)).map(([k]) => k) })), list = []; for (const x of by) { const p = list.at(-1); if (p && p.to.join() === x.to.join()) p.g2 = x.g; else list.push({ g1: x.g, g2: x.g, to: x.to }); }
    const sure = Object.entries(hears).every(([k, L]) => k === id || k === 'mac' || (L.length && L.every(Boolean))); return list.map((x) => row(b, 'out', 'avb', x.g1 * 8 - 7, x.g2 * 8, { to: x.g2 * 8, note: x.to.length ? `to ${x.to.map((k) => NAME[k]).join(' and ')}` : sure ? 'nobody listens to it' : 'I do not know who listens to it', free: !x.to.length })); };
  const ins = (b, id) => { const L = hears[id]; if (!L?.length) return []; const known = L.filter(Boolean), miss = L.length - known.length; return [...ranges(known).map((r) => row(b, 'in', 'avb', r.from, r.to, { who: r.who, sfrom: r.sfrom, sto: r.sto, note: r.who ? `from ${NAME[r.who] || r.who} ${span(r.sfrom, r.sto)}${L.some((h) => h?.guess) ? ', recognised by the sound' : ''}` : 'not connected', free: !r.who, moved: !!r.who && r.sfrom !== r.from })), ...(miss ? [row(b, 'in', 'avb', 0, 0, { note: 'not read yet', free: true })] : [])]; };
  const sync = (m) => (m.clock === undefined ? {} : { sub: m.clock === 1 ? 'AVB clock: locked' : 'AVB clock: not locked' }), R = r24 && box('r24', 0, '24R', sync(r24)), C = c32 && box('c32', 0, 'SL32', sync(c32)), A = avbPart && box('mavb', 1, 'AVB', { sub: `${avbPart.name}${rate(avbPart.name) ? `, ${rate(avbPart.name) / 1000} kHz` : ''}` }), U = usbPart && box('musb', 1, 'USB', { sub: `${usbPart.name}${rate(usbPart.name) ? `, ${rate(usbPart.name) / 1000} kHz` : ''}`, ...(mac.devices && !rate(usbPart.name) && { off: 'not visible' }) });
  const out = { r24: R ? outs(R, 'r24', 64) : [], c32: C ? outs(C, 'c32', 64) : [], mac: [] }, inn = { r24: R ? ins(R, 'r24') : [], c32: C ? ins(C, 'c32') : [], mac: [] };
  if (A) { inn.mac = macIn.length ? ins(A, 'mac') : [row(A, 'in', 'avb', 1, avbPart.in, { note: mac.streams ? 'nothing comes' : 'not read yet', free: true })]; out.mac = outs(A, 'mac', avbPart.out); }
  const plays = { r24: r24 ? r24.channels.filter((c) => c.src === 'avb').length + (r24.main?.external ? 2 : 0) : 0, c32: c32 ? c32.channels.filter((c) => c.src === 'avb').length : 0 };
  for (const [id, rows] of Object.entries(inn)) for (const r of rows) if (r.who && out[r.who]) for (const o of out[r.who]) if (o.from <= r.sto && o.to >= r.sfrom) line(o, r, 'avb', id === 'mac' ? undefined : plays[id]);
  if (C && U) { const co = row(C, 'out', 'usb', 1, usbPart.in, { note: 'to the iMac' }), ci = row(C, 'in', 'usb', 1, usbPart.out, { note: 'from the iMac' }), mi = row(U, 'in', 'usb', 1, usbPart.in, { note: 'from the SL32' }), mo = row(U, 'out', 'usb', 1, usbPart.out, { note: 'to the SL32' }); line(co, mi, 'usb', 0); line(mo, ci, 'usb', c32.channels.filter((c) => c.src === 'usb').length); }
  // The joined devices and the programs that use them. How many different channels a program really uses, by kind and direction.
  const count = (list, k) => new Set(list.flatMap((p) => (p[k] ? [p[k]] : []))).size, uses = { [names.sr]: sr && !sr.error && { id: 'sr', title: 'SuperRack', sub: [sr.snapshot && `snapshot “${sr.snapshot}”`, sr.buffer && `buffer ${sr.buffer}`].filter(Boolean).join(' · '), in: sr.racks.flatMap((r) => r.in), out: sr.racks.flatMap((r) => r.out) }, [names.song]: song && { id: 'song', title: 'Studio One', sub: song.name ? `song “${song.name}”` : '', in: song.ins.flatMap((x) => x.ports), out: song.outs.flatMap((x) => x.ports) } }, warn = [];
  for (const [i, a] of joined.entries()) { const parts = layout(a), use = uses[a.name], clock = a.parts.find((p) => p.uid === a.clock), fit = a.parts.filter((p) => p.drift).map((p) => KIND[partKind(p.uid)] === 'iMac' ? 'the speakers' : KIND[partKind(p.uid)]);
    const J = box(`agg${i}`, 2, a.name, { sub: [rate(a.name) ? `${rate(a.name) / 1000} kHz` : '', clock ? `clock ${KIND[partKind(clock.uid)]}` : 'clock: not set', fit.length ? `follows it: ${[...new Set(fit)].join(', ')}` : ''].filter(Boolean).join(' · ') }), P = use && box(use.id, 3, use.title, { sub: use.sub });
    if (a.name === names.sr && !orderOk(a, names.parts)) warn.push(`${a.name} is put together in another order. The numbers of the racks in “Connections” may be wrong.`);
    for (const side of ['in', 'out']) for (const p of parts) { const n = p[side]; if (!n) continue; if (p.kind === 'mac' && !(use && count(use[side], 'mac'))) continue; const size = n[1] - n[0] + 1, used = use ? count(use[side], p.kind) : 0, r = row(J, side, p.kind, n[0], n[1], { note: p.kind === 'mac' ? p.name : `${KIND[p.kind]} ${span(1, size)}`, free: !used }), near = (side === 'in' ? { avb: inn.mac, usb: U?.rows.filter((x) => x.side === 'in') } : { avb: out.mac, usb: U?.rows.filter((x) => x.side === 'out') })[p.kind] || [];
      if (side === 'in') for (const l of lines) if (near.some((x) => x.id === l.b)) l.n = Math.max(l.n || 0, used);
      for (const x of near) side === 'in' ? line(x, r, p.kind, used) : line(r, x, p.kind, used); if (P) { const q = row(P, side, p.kind, 1, size, { used, note: used ? `uses ${used} of ${size}` : 'not used', free: !used }); side === 'in' ? line(r, q, p.kind, used) : line(q, r, p.kind, used); } } }
  // The turn inside SuperRack: what comes in over one road and goes out over another. A recording in Studio One makes no such turn.
  const S = boxes.find((b) => b.id === 'sr'), kinds = (list) => ['avb', 'usb'].filter((k) => list.some((x) => x[k])); if (S) for (const i of ['avb', 'usb']) for (const o of ['avb', 'usb']) { const n = sr.racks.filter((r) => kinds(r.in).includes(i) && kinds(r.out).includes(o)).length, at = (side, k) => S.rows.find((r) => r.side === side && r.kind === k); if (n && at('in', i) && at('out', o)) lines.push({ a: at('in', i).id, b: at('out', o).id, kind: o, n, turn: true }); }
  for (const [id, rows] of Object.entries(inn)) for (const r of rows) if (r.moved) warn.push(`${NAME[id]}: AVB ${span(r.from, r.to)} comes from ${NAME[r.who] || r.who} ${span(r.sfrom, r.sto)}, not from the same numbers.`);
  return { boxes, lines, warn };
}
