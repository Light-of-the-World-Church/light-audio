// patch.mjs: every socket and every cable of the sound path, as columns counted from 1 down, like a patch bay.
// Pure function: it only rearranges what was already read. Nothing is sent anywhere.
//   in (24R sockets, 32 sockets) -> 24R channel -> AVB from the 24R -> SuperRack -> USB to the 32 -> 32 channel
// Both consoles have four layers side by side: each channel keeps a number in every layer and listens to one of them.
import { traceChannels, sentBy, mainLink } from './sound.mjs';
import { waysOf, best, saidWay, wrongWay } from './studio.mjs';
import { loopsOf } from './loops.mjs'; import { tracksOf } from './record.mjs'; import { earsOf } from './ears.mjs';
export const SIZE = { a24: 24, a32: 32, r24: 32, avb: 64, sr: 32, usb: 64, c32: 32 }; // how many there are; a column grows by itself if a higher number is used
export const LAYERS = ['analog', 'avb', 'usb', 'sd'];
const channel = (v) => v >= 1 && v <= 32;

// Which numbers of a console bring the sound that the Mac sends on one of its AVB outputs. Empty = nobody listens to it.
export const macHeard = (con, avb) => (con?.hears || []).flatMap((h, i) => (h?.who === 'mac' && h.send === Math.ceil(avb / 8) ? [i * 8 + ((avb - 1) % 8) + 1] : []));

// The channels that play what the Mac sends on this AVB output now.
const fromMac = (cons, avb) => ['c32', 'r24'].flatMap((k) => macHeard(cons[k], avb).flatMap((n) => cons[k].channels.filter((c) => c.src === 'avb' && c.avb === n).map((c) => `${k}-${c.n}`))), sayId = (id) => `${id.startsWith('c32') ? 'SL32' : '24R'}, channel ${id.slice(4)}`;
// What the 32 puts on each number of its outputs, to the network and to the Mac: a channel (or only its socket, see sentBy), or a mix.
const sendsOf = (con, map) => Object.fromEntries(Object.entries(map || {}).filter(([, v]) => v).map(([n, v]) => { const c = channel(v) && con.channels[v - 1]; return [n, c ? { ch: v, name: c.name, ...(c.send === 'analog' && c.src !== 'analog' && { socket: c.analog }) } : { mix: v }]; }));

export function patchOf({ c32, r24, sr, song }) {
  if (!c32 && !r24) return null;
  const links = [], side = { usbIn: [], avbOut: [], ...(c32 && { sends: { avb: sendsOf(c32, c32.avbSend), usb: sendsOf(c32, c32.usbSend) } }), ...(r24 && { send24: Object.fromEntries(r24.channels.map((c) => [c.n, c.send === 'analog' ? 'analog' : 'digital'])) }) }, names = {}, more = {}, max = { ...SIZE }; const id = (c, n) => { max[c] = Math.max(max[c], n); return `${c}-${n}`; };
  const cable = (a, b, kind, x = {}) => links.push({ a, b, kind, ...x }); const name = (key, text) => { if (text && !names[key]) names[key] = text; }; const add = (key, x) => { more[key] = { ...more[key], ...x }; };
  // lay = the number that is set in each layer, also in the three that are not played now. The 24R has only a stereo SD player: there every channel above 2 says "2", which is nobody's choice.
  const layers = (con) => { const few = con.channels.every((c) => (c.sd || 0) <= 2); return (c) => ({ src: c.src, lay: LAYERS.map((k) => (k === 'sd' && few && c.n > 2 && c.src !== 'sd' ? 0 : c[k] || 0)) }); };
  const lay24 = r24 && layers(r24), lay32 = c32 && layers(c32), ends = {}, by32 = c32 ? mainBy(c32) : {}, by24 = r24 && !r24.main?.external ? mainBy(r24) : {};
  const taken = new Set([...(r24?.channels || []).filter((c) => c.src === 'avb').map((c) => c.avb), ...(r24?.main?.external ? r24.main.avbIn : [])]); // what the 24R really takes from the 32
  for (const c of r24?.channels || []) {
    const me = id('r24', c.n), n = c[c.src]; name(me, c.name); add(me, lay24(c)); ends[me] = heardIn(r24, by24, c); if (!n) continue;
    if (c.src === 'analog') { cable(id('a24', n), me, 'analog'); name(`a24-${n}`, c.name); }
    else if (c.src === 'avb') { const from = sentBy(c32, n); if (from?.socket) { cable(id('a32', from.socket), me, 'avb', { via: n, by: from.ch }); name(`a32-${from.socket}`, c.name); if (from.special) add(`c32-${from.ch}`, { gives: { socket: from.socket, avb: n, to: c.n, name: c.name } }); } else if (from) add(me, { back: from.ch }); } // back = the sound that the 32 already plays, coming round again
  }
  for (const [i, v] of Object.entries(r24?.avbSend || {})) if (channel(v)) { cable(`r24-${v}`, id('avb', +i), 'avb'); name(`avb-${i}`, r24.channels[v - 1]?.name); } else if (v) name(id('avb', +i), `mix ${v}`);
  for (const r of (!sr?.error && sr?.racks) || []) {
    const me = id('sr', r.rack), inn = r.in.filter((x) => x.avb); if (r.in.length || r.out.length) name(me, r.name); // a stereo rack has two ports, so left and right stay apart
    for (const x of inn) cable(id('avb', x.avb), me, 'avb', { pb: `${me}#${x.leg}` }); for (const x of r.out) if (x.usb) { cable(me, id('usb', x.usb), 'usb', { pa: `${me}#${(inn.find((y) => y.leg === x.leg) || inn[0] || x).leg}` }); name(`usb-${x.usb}`, r.name); }
    // The other two roads of SR3: a rack may also take from the 32 over USB and send over AVB. Shown apart (side), because these sounds run against the usual way.
    for (const x of r.in) if (x.usb) { const n = c32?.usbSend?.[x.usb]; side.usbIn.push({ n: x.usb, rack: me, leg: x.leg, from: channel(n) ? `channel ${n} on the SL32${c32.channels[n - 1]?.name ? `, ${c32.channels[n - 1].name}` : ''}` : n ? `mix ${n} on the SL32` : '', name: r.name }); }
    for (const x of r.out) if (x.avb) { const ids = fromMac({ c32, r24 }, x.avb), to = ids.map(sayId); side.avbOut.push({ n: x.avb, rack: me, leg: x.leg, to, ids, name: r.name }); if (to.length) (ends[me] ??= []).push(...to); }
  }
  const trouble = Object.fromEntries((c32 && r24 && sr && !sr.error ? traceChannels(c32, r24, sr) : []).filter((t) => t.active && t.problem).map((t) => [`c32-${t.n}`, t.problem]));
  for (const c of c32?.channels || []) {
    const me = id('c32', c.n), n = c[c.src]; name(me, c.name); ends[me] = heardIn(c32, by32, c); const lost = r24 ? Object.keys(c32.avbSend).filter((i) => c32.avbSend[i] === c.n && !taken.has(+i)).map(Number) : [];
    add(me, { ...lay32(c), ...(lost.length && { lost }), ...(c.mute && { mute: true }), ...(!c.mute && !(c.fader > 0.5) && { shut: true }), ...(trouble[`c32-${c.n}`] && { problem: trouble[`c32-${c.n}`] }) });
    if (n && c.src === 'usb') cable(id('usb', n), me, 'usb'); else if (n && c.src === 'avb') cable(id('avb', n), me, 'avb'); else if (n && c.src === 'analog') { cable(id('a32', n), me, 'analog'); name(`a32-${n}`, c.name); }
    if (c.src !== 'avb' && c.avb) cable(id('avb', c.avb), me, 'avb', { backup: true });
  }
  const s1Takes = new Set((song?.ins || []).flatMap((x) => x.ports.map((p) => (p.avb ? `avb-${p.avb}` : p.usb && channel(c32?.usbSend?.[p.usb]) ? `c32-${c32.usbSend[p.usb]}` : '')))); for (const k of s1Takes) if (k) (ends[k] ??= []).push('recording');
  const colour = paint(links, ends), s1 = song && studio({ c32, r24, sr, song, links, colour, max }); reach([...links, ...(s1?.links || [])], ends, add); const used = new Set(links.filter((l) => !l.backup).flatMap((l) => [l.a, l.b]));
  const rows = (c) => Array.from({ length: max[c] }, (_, i) => { const k = `${c}-${i + 1}`; return { id: k, n: i + 1, name: names[k] || '', on: used.has(k), c: colour[k] || 0, ...more[k] }; });
  return { cols: [
    { id: 'in', title: 'Input', groups: [{ title: '24R', rows: r24 ? rows('a24') : [] }, { title: 'SL32', rows: c32 ? rows('a32') : [] }] },
    { id: 'r24', title: '24R', mix: true, groups: [{ rows: r24 ? rows('r24') : [] }] },
    { id: 'avb', title: 'AVB from the 24R', groups: [{ rows: rows('avb') }] },
    { id: 'sr', title: 'SuperRack', groups: [{ rows: sr && !sr.error ? rows('sr') : [] }] },
    { id: 'usb', title: 'USB', groups: [{ rows: rows('usb') }] },
    { id: 'c32', title: 'SL32', mix: true, groups: [{ rows: c32 ? rows('c32') : [] }] },
  ], links, wait: [!r24 && '24R', !c32 && 'SL32', (!sr || sr.error) && 'SuperRack'].filter(Boolean), main: mainOf(c32, r24), side, loops: loopsIn({ c32, r24, sr }),
    ears: earsOf({ r24 }).map((e) => ({ n: e.n, name: e.who, ...(e.mute && { mute: true }), from: e.rows.map((r) => r.n) })), // who hears whom; how loud is asked for only when a path is chosen (/api/ears), because musicians move it all the time
    ...(s1 && { s1 }) };
}

export const loopsIn = ({ c32, r24, sr }) => { const by = c32 ? mainBy(c32) : {}; return loopsOf({ c32: c32 && { ...c32, channels: c32.channels.map((c) => ({ ...c, viaMain: c.n in by })) }, r24, sr }); }; // with the groups, through which a channel also reaches the Main

// Where a channel is heard, apart from what is sent on to another device: Main, the in-ear mixes, another mix such as the stream.
// It is about the route: a mute or a fader that is down changes nothing here. The solo bus is only for the person at the console.
function heardIn(con, main, c) {
  const out = main[c.n] ? ['Main'] : [], mixes = [];
  for (const x of con.aux || []) { if (x.group || (x.pair && x.n % 2 === 0) || /solo/i.test(x.name) || !(c.sends ? c.sends[x.n] : c.aux?.includes(x.n))) continue; const t = /IEM/i.test(x.name) ? 'IEM' : x.name || `mix ${x.n}`; if (!mixes.includes(t)) mixes.push(t); }
  return [...out, ...mixes.sort((a, b) => (b === 'IEM') - (a === 'IEM'))];
}
// Does every branch come to somebody: Main, IEM, another mix, a recording? A branch that does not is marked "stop", and the place where it ends too.
// A sound that is heard, only never in the Main (a click), gets the name of its end instead (tag).
function reach(links, ends, add) {
  const live = links.filter((l) => !l.backup && !l.idle), next = (l) => live.filter((z) => z.a === l.b && (!l.pb || !z.pa || z.pa === l.pb)), known = new Map();
  const own = (id) => ends[id] || (/^(s1i|ret)-/.test(id) ? ['recording'] : []), of = (l) => { if (!known.has(l)) { known.set(l, new Set()); known.set(l, new Set([...own(l.b), ...next(l).flatMap((z) => [...of(z)])])); } return known.get(l); };
  for (const l of live) if (!of(l).size) l.stop = true;
  const into = new Set(live.map((l) => l.b)), out = new Set(live.map((l) => l.a)), rows = new Set([...into, ...Object.keys(ends)]);
  for (const id of rows) { const all = new Set([...own(id), ...live.filter((l) => l.a === id).flatMap((l) => [...of(l)])]), mine = own(id); if (/^(s1i|ret)-/.test(id)) continue; add(id, { ...(mine.length && { ends: mine }), ...(into.has(id) && !out.has(id) && !mine.length && { stop: true }), ...(into.has(id) && mine.length && !all.has('Main') && { tag: mine[0] }) }); }
}

// Groups are the four Subs and every aux that is set to work as a group (busmode 0.5; the right half of a pair is left out).
// The way out: channels -> (a group) -> Main of the 32 -> two AVB channels -> Main output of the 24R. ch = which channels reach the Main, and through which groups.
export function mainBy(con) {
  const c32 = con, ch = {}; for (const c of c32.channels) { const by = [...(c.aux || []).map((i) => c32.aux?.find((x) => x.n === i)).filter((x) => x?.group && !/^Ax \d+$/.test(x.name || '')), ...(c.subs || []).map((i) => c32.sub?.find((x) => x.n === i))].filter((x) => x?.toMain); if (c.toMain || by.length) ch[c.n] = c.toMain ? [] : [...new Set(by.map((x) => (x.name || `group ${x.n}`) + (x.mute ? ' (mute)' : '')))]; }
  return ch;
}
function mainOf(c32, r24) {
  if (!c32?.main || !r24?.main) return null; const ok = mainLink(c32, r24), ch = mainBy(c32);
  const groups = [...(c32.sub || []), ...(c32.aux || []).filter((x) => x.group)].filter((x) => x.name && !/^(Ax|Sub) \d+$/.test(x.name)).map((x) => ({ name: x.name, mute: !!x.mute, main: !!x.toMain }));
  return { ok, lr: r24.main.external ? [...r24.main.avbIn] : null, avb: ok ? [...r24.main.avbIn].sort((a, b) => a - b) : [], ch, mute32: !!c32.main.mute, mute24: !!r24.main.mute, groups };
}

// Studio One beside the same columns: AVB -> its inputs, its outputs -> USB -> the 32. Its cables are kept apart (s1.links), so the picture of a service does not change.
function studio({ c32, r24, sr, song, links, colour, max }) {
  const out = [], cable = (a, b, kind, c, x = {}) => out.push({ a, b, kind, c, ...x }), ways = waysOf(c32, sr), fed = new Set(links.filter((l) => l.b.startsWith('usb-')).map((l) => l.b));
  const where = (p) => (p.usb ? `USB ${p.usb}` : p.avb ? `AVB ${p.avb} to the network` : 'the speakers of the iMac');
  const ins = song.ins.map((x) => { const id = `s1i-${x.n}`; let c = 0; for (const p of x.ports) if (p.avb && p.avb <= max.avb) { c ||= colour[`avb-${p.avb}`] || 0; cable(`avb-${p.avb}`, id, 'avb', colour[`avb-${p.avb}`] || 0, { pb: `${id}#${p.leg}` }); } else if (p.usb && channel(c32?.usbSend[p.usb])) { const n = c32.usbSend[p.usb]; c ||= colour[`c32-${n}`] || n; cable(`c32-${n}`, id, 'usb', colour[`c32-${n}`] || n, { pb: `${id}#${p.leg}`, rec: p.usb }); } return { id, n: x.n, name: x.name, c, on: x.ports.length > 0, legs: x.ports.map((p) => p.leg), src: x.ports[0] && (x.ports[0].avb ? 'avb' : 'usb'), lay: ['', ...['avb', 'usb'].map((k) => x.ports.filter((p) => (k === 'avb' ? p.avb : !p.avb)).map((p) => p[k] || 'iMac').join('/')), ''], said: saidWay(x.name)?.words, problem: wrongWay(x) || undefined, from: x.ports.map((p) => (p.usb ? `USB ${p.usb} from the SL32` : p.avb ? `AVB ${p.avb}` : 'the microphone of the iMac')) }; });
  const other = []; const listens = (k) => [...(c32?.channels || []).filter((x) => x.usb === k && x.src === 'usb').map((x) => `c32-${x.n}`), ...(c32?.returns || []).filter((x) => (x.usb === k || x.usb2 === k) && x.src === 'usb').map((x) => `ret-${x.n}`)], heard = {};
  const outs = song.outs.map((x) => { const id = `s1o-${x.n}`, to = x.ports.filter((p) => p.usb), hit = to.flatMap((p) => listens(p.usb))[0], c = to.length ? (hit?.startsWith('c32-') ? Number(hit.slice(4)) : (x.n * 5) % 32 + 1) : 0; for (const p of to) { cable(id, `usb-${p.usb}`, 'usb', c, { pa: `${id}#${p.leg}` }); (heard[p.usb] ??= []).push({ n: x.n, name: x.name, c }); } for (const p of x.ports) if (!p.usb) other.push({ n: p.avb || p.mac, bus: p.avb ? 'avb' : 'mac', out: id, leg: p.leg, name: x.name, ids: p.avb ? fromMac({ c32, r24 }, p.avb) : [], to: p.avb ? fromMac({ c32, r24 }, p.avb).map(sayId) : ['the speakers of the iMac'] }); return { id, n: x.n, name: x.name, c, on: x.ports.length > 0, legs: x.ports.map((p) => p.leg), tracks: x.tracks, to: x.ports.map(where) }; });
  // From USB on: solid = the 32 plays this path now, dotted = the number is set there, but the channel listens to something else.
  for (const w of ways) w.usb.forEach((k, i) => { if (w.ready && !fed.has(`usb-${k}`)) cable(`usb-${k}`, w.id, 'usb', heard[k]?.[0].c || 0, w.stereo ? { pb: `${w.id}#${i}` } : {}); else if (!w.by) cable(`usb-${k}`, w.id, 'usb', heard[k]?.[0].c || 0, { idle: true, ...(w.stereo && { pb: `${w.id}#${i}` }) }); });
  // Inside Studio One: an input is recorded on a track, a track plays into an output. Two separate ways (#in, #out): what is being recorded does not come out by itself.
  const tracks = (song.tracks || []).map((t) => { const i = ins[t.in - 1], o = outs[t.out - 1]; return { id: `s1t-${t.n}`, n: t.n, name: t.name, c: i?.c || 0, on: !!(i || o), ...(i && { takes: i.name, rec: i.on }), ...(o && { plays: o.name, out: o.on }) }; }), inner = [];
  for (const t of song.tracks || []) { const i = song.ins[t.in - 1], o = outs[t.out - 1], b = `s1t-${t.n}`; if (i) for (const p of i.ports.length ? i.ports : [null]) inner.push({ a: `s1i-${i.n}`, b, kind: 'take', c: ins[t.in - 1].c, pb: `${b}#in`, ...(p && { pa: `s1i-${i.n}#${p.leg}` }) }); if (o) inner.push({ a: b, b: o.id, kind: 'play', c: o.c, pa: `${b}#out` }); }
  const rets = (c32?.returns || []).filter((r) => r.usb).map((r) => ({ id: `ret-${r.n}`, n: r.n, name: r.name, src: r.src, lay: [r.n, r.avb || 0, r.usb, 0], mute: r.mute || undefined, c: heard[r.usb]?.[0].c || 0, on: true }));
  return { song: song.name, savedAt: song.savedAt, ins, tracks, inner, outs, other, rets, links: out, ways, best: c32 ? best(ways, c32) : [], heard, routed: song.outs.filter((x) => x.ports.some((p) => p.usb)).length, songs: song.songs || [], record: { ...recording(song, { c32, r24, sr }), tracks: tracksOf(song, { c32, r24 }) } };
}

// Before a recording: which sounds are recorded, and at which point. raw = straight from the 24R, before SuperRack; done = as the 32 gets it back, after SuperRack.
// A fader that is down changes nothing here: the 24R sends before it. So every channel that comes from the 24R is listed, not only the open ones.
export function recording(song, { c32, r24, sr }) {
  const from = (test) => song.ins.filter((x) => x.ports.some(test)).map((x) => x.name), loose = song.ins.filter((x) => !x.ports.length).map((x) => x.name); if (!c32 || !r24) return { rows: [], loose, wet: [], other: [], wrong: [] };
  const rows = traceChannels(c32, r24, sr?.error ? null : sr).filter((t) => t.stageCh || t.active).map((t) => ({ n: t.n, name: t.name, mute: !!t.mute, stage: t.stageCh || null, send: t.stageCh ? r24.channels[t.stageCh - 1]?.send : null, net: !!t.stageCh && r24.channels[t.stageCh - 1]?.src !== 'analog', raw: t.stageCh ? from((p) => p.avb && r24.avbSend[p.avb] === t.stageCh) : [], done: from((p) => p.usb && c32.usbSend[p.usb] === t.n) }));
  const wet = r24.channels.filter((c) => c.send !== 'analog' && c.postDsp && song.ins.some((x) => x.ports.some((p) => p.avb && r24.avbSend[p.avb] === c.n))).map((c) => c.name || String(c.n)); // sent after the console's own processing
  const known = new Set(rows.flatMap((r) => [...r.raw, ...r.done])), other = song.ins.filter((x) => x.ports.length && !known.has(x.name)).map((x) => ({ name: x.name, from: [...new Set(x.ports.map((p) => (p.avb ? r24.avbSend[p.avb] : 0)))].filter(Boolean) }));
  return { rows, loose, wet, other, wrong: song.ins.map((x) => [x.name, wrongWay(x)]).filter((x) => x[1]) };
}

// One colour for one sound, from its socket to its channel on the 32. The colour is the number of the first 32 channel it reaches, so it stays the same
// from day to day. 0 = grey: the path does not start at a socket, or does not reach the 32.
function paint(links, heard = {}) {
  const live = links.filter((l) => !l.backup), A = (l) => l.pa || l.a, B = (l) => l.pb || l.b, col = {}; const ends = [...new Set(live.map((l) => l.b).filter((x) => x.startsWith('c32-')))].sort((x, y) => x.slice(4) - y.slice(4));
  for (const end of ends) {
    const seen = new Set([end]), mine = [], todo = [end]; while (todo.length) { const x = todo.pop(); for (const l of live) if (B(l) === x) { mine.push(l); if (!seen.has(A(l))) { seen.add(A(l)); todo.push(A(l)); } } }
    if (![...seen].some((x) => /^a(24|32)-/.test(x))) continue; const c = [...seen].map((x) => col[x]).find(Boolean) || Number(end.slice(4)); for (const x of seen) col[x] ??= c; for (const l of mine) l.c ??= col[B(l)];
  }
  // Heard, but not on the 32 (a talkback that goes only to the IEM): its own colour too, a number nobody uses.
  const busy = new Set(Object.values(col)); for (const l of live) if (/^a(24|32)-/.test(l.a) && !col[l.a] && heard[l.b]?.length) { const own = Number(l.b.split('-')[1]), c = !busy.has(own) ? own : Array.from({ length: 33 }, (_, i) => i + 1).find((x) => !busy.has(x)); if (!c) continue; busy.add(c); l.c = col[l.a] = c; col[l.b] ??= c; }
  for (let round = 0; round < 6; round++) for (const l of live) if (!l.c && col[A(l)]) { l.c = col[A(l)]; col[B(l)] ??= l.c; } // side branches keep the colour of the sound they carry
  for (const l of links) { l.c ??= l.backup ? col[l.a] || 0 : 0; for (const [port, node] of [[l.pa, l.a], [l.pb, l.b]]) if (port && col[port]) col[node] ??= col[port]; }
  return col;
}
