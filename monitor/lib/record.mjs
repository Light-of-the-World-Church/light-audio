// record.mjs: what each track of a song really records, and what is known while it records. Pure functions and one small memory; reads nothing by itself.
const ABC = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sht', ъ: 'a', ь: '', ю: 'iu', я: 'ia' };
const WAY = new Set(['avb', 'usb', 'sr', 'sl32', '24r', 'st']); // words for the way, not for the person
// "Соня К. AVB" and "Sonia K" are the same words.
export const wordsOf = (name) => String(name || '').normalize('NFC').toLowerCase().replace(/[а-я]/g, (c) => ABC[c] ?? c).replace(/y/g, 'i').split(/[^a-z0-9]+/).filter((w, _, all) => w && !WAY.has(w) && !((w === 'l' || w === 'r') && all.includes('l') && all.includes('r'))); // "L/R" together only says stereo
const alike = (a, b) => a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));
// How much of the first name is found in the second: 1 = all of it, 0 = nothing, null = there is no name to judge by.
export function sameName(a, b) { const A = wordsOf(a), B = wordsOf(b); return !A.length || !B.length || /^(track|audio|channel|ch) ?\d*$/i.test(a) ? null : A.filter((x) => B.some((y) => alike(x, y))).length / A.length; }

// What a console sends is a channel (1-32) or one of its mixes. 64 and 65 are Main left and right, 40-55 the aux mixes 1-16 (seen on both consoles, 2026-12-25); of the rest the name is not known.
export const mixName = (con, v) => (v === 64 || v === 65 ? `Main ${v === 64 ? 'L' : 'R'}` : v >= 40 && v <= 55 ? con?.aux?.find((a) => a.n === v - 39)?.name || `Aux ${v - 39}` : 'микс');
// One line for each track: which input it takes, over which bus and number, and which channel sends there.
// wrong = its name says one thing and it takes another; none = nothing comes in, although it has a name; empty = no name and no input.
export function tracksOf(song, { c32, r24 } = {}) {
  const from = (p) => { const [con, map, k] = p.avb ? [r24, r24?.avbSend, p.avb] : p.usb ? [c32, c32?.usbSend, p.usb] : [], v = map?.[k], ch = v >= 1 && v <= 32 ? con.channels[v - 1] : null; return { bus: p.avb ? 'avb' : p.usb ? 'usb' : 'mac', n: p.avb || p.usb || p.mac, ...(v && { con: p.avb ? 'r24' : 'c32', ...(ch || v <= 32 ? { ch: v, name: ch?.name || '' } : { mix: v, name: mixName(con, v) }) }) }; };
  const L = (song.tracks || []).map((t) => { const i = song.ins[t.in - 1], legs = (i?.ports || []).map(from), fit = legs.length ? sameName(t.name, i.name) : null; return { n: t.n, name: t.name, input: i?.name || '', in: t.in || 0, legs, fit }; });
  for (const t of L) { const twin = L.find((x) => x !== t && x.in && x.in === t.in && x.legs.length && x.fit > (t.fit ?? -1)); const better = t.fit !== null && t.fit < 1 && song.ins.some((x) => x.n !== t.in && x.ports.length && sameName(t.name, x.name) > t.fit);
    t.say = !t.legs.length ? (t.name ? 'none' : 'empty') : t.fit === 0 || better ? 'wrong' : 'ok'; if (t.say === 'wrong' && twin) t.twin = { n: twin.n, name: twin.name }; }
  for (const t of L) delete t.fit;
  return L;
}

// Studio One names the files after the track: "Preacher/Speaker" becomes "Preacher_Speaker(2).wav".
const fileKey = (name) => String(name).normalize('NFC').replace(/[\\/:*?"<>|]/g, '_').trim().toLowerCase();
export function writtenBy(files, tracks) { const by = new Map(); for (const t of tracks) if (t.name) by.set(fileKey(t.name), t); const out = new Map(); for (const f of files) { const t = by.get(fileKey(String(f.name).replace(/\.wav$/i, '').replace(/\(\d+\)$/, ''))); if (t) out.set(t.n, t); } return [...out.values()]; }

// While it records. What can be known from outside: which files grow, and whether the channel that feeds a track has sound. The levels inside Studio One are not seen.
//   apart: the track is quiet, but a channel with the same name plays at this moment = the track listens to the wrong place.
//   gone: the file of one track stopped growing while the others go on.
export class RecordWatch {
  constructor(quiet = 20000) { this.quiet = quiet; this.clear(); }
  clear() { this.since = 0; this.heard = new Map(); this.was = new Map(); this.lost = new Map(); this.look = 0; }
  update({ takes, tracks = [], L24, L32, r24, c32, disk }, t = Date.now()) {
    const files = takes?.files || []; if (!files.length) { this.clear(); return null; }
    if (!this.since) { const born = files.map((f) => f.born).filter((x) => x > t - 864e5 && x <= t); this.since = born.length ? Math.min(...born) : t; }
    const on = writtenBy(files, tracks), now = new Set(on.map((x) => x.n));
    if (takes.at !== this.look) { this.look = takes.at; for (const x of on) { this.was.set(x.n, x); this.lost.delete(x.n); } for (const [n] of this.was) if (!now.has(n)) this.lost.set(n, (this.lost.get(n) || 0) + 1); }
    const level = (l) => (l.con === 'r24' ? L24 : l.con === 'c32' ? L32 : null)?.ch[l.ch - 1], known = on.filter((x) => x.legs.some(level)), out = { since: this.since, files: files.length, tracks: on.length, known: known.length, playing: 0, quiet: [], apart: [], gone: [...this.lost].filter(([, k]) => k >= 2).map(([n]) => ({ n, name: this.was.get(n).name })) };
    for (const x of known) { const seen = x.legs.map(level).filter(Boolean); if (!this.heard.has(x.n)) this.heard.set(x.n, { at: t, ever: false }); const h = this.heard.get(x.n); if (seen.some((s) => !s.silent)) { h.at = t; h.ever = true; out.playing++; continue; }
      if (t - h.at < this.quiet) continue; const min = Math.floor((t - h.at) / 60000), mine = new Set(x.legs.map((l) => `${l.con}-${l.ch}`)), other = [['r24', r24, L24], ['c32', c32, L32]].flatMap(([con, m, L]) => (m?.channels || []).filter((c) => sameName(x.name, c.name) === 1 && sameName(c.name, x.name) === 1 && !mine.has(`${con}-${c.n}`) && L?.ch[c.n - 1]?.playing && L.ch[c.n - 1].strong).map((c) => ({ con, ch: c.n })))[0];
      if (other) out.apart.push({ n: x.n, name: x.name, ...other }); else if (!h.ever) out.quiet.push({ n: x.n, name: x.name, min }); }
    const sides = on.reduce((a, x) => a + Math.max(1, x.legs.length), 0) || files.length; if (disk) out.disk = { free: disk.freeGB, hours: Math.floor((disk.freeGB * 1e9) / (sides * 144000 * 3600)) }; // 48 kHz, 24 bit
    return out;
  }
}
