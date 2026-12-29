// loops.mjs: does a sound come back to itself? Every device is the same thing: in (a bus and a number) -> a channel -> out (a bus and a number).
// So a detour is fine and can be made on purpose; a closed circle is not, because the channel then hears itself and may start to howl. Pure: only looks.
//   A channel of a console that sends its SOCKET (Digital Send Source: Analog) while it plays something else breaks the circle: what goes out is not what comes back.
const LABEL = { r24: 'channel %n on the 24R', c32: 'channel %n on the SL32', sr: 'rack %n', ret: 'stereo input %n on the SL32', main: 'Main on the SL32' };
// Which console or computer each group of 8 AVB inputs listens to. The 32 says "None" for all eight groups in every snapshot since 20.12, and still it hears the 24R number for number:
// on 27.12.2026 its channel 28 (AVB 29) had exactly the level of the click on the 24R. So "None" everywhere means "not said here", not "nothing is connected". (finding N43)
export const hearsOf = (con, other) => { const L = con?.hears || []; return L.length && L.every((h) => h && h.who === '') ? L.map((_, i) => ({ who: other, send: i + 1, guess: true })) : L; };
// The number that a console hears on its own AVB input i: from whom, and which number there. Not known = the usual one to one from the other console.
export function heardOn(con, other, i) { const h = hearsOf(con, other)[Math.ceil(i / 8) - 1]; return h ? { who: h.who, n: (h.send - 1) * 8 + ((i - 1) % 8) + 1 } : { who: other, n: i }; }

export function edgesOf({ c32, r24, sr }) {
  const E = [], racks = (!sr?.error && sr?.racks) || [], edge = (a, b, by) => E.push({ a, b, by }), con = { c32, r24 }, plays = (c) => !(c.send === 'analog' && c.src !== 'analog'); // plays: what it sends on is what it plays
  const sender = (id, map, i) => { const v = map?.[i], c = v >= 1 && v <= 32 ? con[id].channels[v - 1] : null; return c ? (plays(c) ? `${id}-${v}` : null) : v && id === 'c32' && isMain(v) ? 'main-1' : null; };
  const mainNo = new Set((r24?.main?.external ? r24.main.avbIn : []).map((i) => c32?.avbSend?.[i]).filter((v) => v > 32)), isMain = (v) => mainNo.has(v);
  const macAvb = (k, from) => { for (const [id, other] of [['c32', 'r24'], ['r24', 'c32']]) for (const c of con[id]?.channels || []) if (c.src === 'avb' && c.avb) { const h = heardOn(con[id], other, c.avb); if (h.who === 'mac' && h.n === k) edge(from, `${id}-${c.n}`, `AVB ${k}`); } };
  for (const [id, other] of [['c32', 'r24'], ['r24', 'c32']]) for (const c of con[id]?.channels || []) if (c.src === 'avb' && c.avb && con[other]) { const h = heardOn(con[id], other, c.avb), a = h.who === other && sender(other, con[other].avbSend, h.n); if (a) edge(a, `${id}-${c.n}`, `AVB ${c.avb}`); }
  for (const r of racks) { for (const x of r.in) { const a = x.avb ? r24 && sender('r24', r24.avbSend, x.avb) : x.usb ? c32 && sender('c32', c32.usbSend, x.usb) : null; if (a) edge(a, `sr-${r.rack}`, x.avb ? `AVB ${x.avb}` : `USB ${x.usb}`); }
    for (const x of r.out) if (x.usb) { for (const c of c32?.channels || []) if (c.src === 'usb' && c.usb === x.usb) edge(`sr-${r.rack}`, `c32-${c.n}`, `USB ${x.usb}`); for (const c of c32?.returns || []) if (c.src === 'usb' && (c.usb === x.usb || c.usb2 === x.usb)) edge(`sr-${r.rack}`, `ret-${c.n}`, `USB ${x.usb}`); } else if (x.avb) macAvb(x.avb, `sr-${r.rack}`); }
  if (c32) for (const c of [...c32.channels.map((c) => ['c32', c]), ...(c32.returns || []).map((c) => ['ret', c])]) if (c[1].toMain || c[1].viaMain) edge(`${c[0]}-${c[1].n}`, 'main-1', 'Main');
  return E;
}
// The shortest closed way through each channel, every circle once.
export function loopsOf(seen) {
  const E = edgesOf(seen), out = [], done = new Set(), next = new Map(); for (const e of E) next.set(e.a, [...(next.get(e.a) || []), e]);
  for (const start of next.keys()) { const from = new Map(), todo = [start]; let last = null; while (todo.length && !last) { const x = todo.shift(); for (const e of next.get(x) || []) { if (e.b === start) { last = e; break; } if (!from.has(e.b)) { from.set(e.b, e); todo.push(e.b); } } }
    if (!last) continue; const way = [last]; while (way[0].a !== start) way.unshift(from.get(way[0].a)); const key = way.map((e) => e.a).sort().join(); if (done.has(key)) continue; done.add(key); const say = (id) => { const [k, n] = id.split('-'); return LABEL[k].replace('%n', n); };
    out.push({ ids: way.map((e) => (e.a === 'main-1' ? 'm32-1' : e.a)), text: way.map((e) => `${say(e.a)} → ${e.by === 'Main' ? '' : `${e.by} → `}`).join('') + say(start) }); }
  return out;
}
