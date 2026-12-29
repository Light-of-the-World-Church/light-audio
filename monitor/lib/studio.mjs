// studio.mjs: where the outputs of Studio One go, read from the saved .song. Reads only: the file is opened for reading, never written, never locked.
// A .song is a zip. Devices/audioiomanager.xml says which socket of the audio device each input and output uses, Devices/audiomixer.xml has their names.
//
// The device "StudioOne Inputs" (Audio MIDI Setup), checked with macOS on 2026-12-23: 1-24 = AVB, 25-88 = USB 1-64 of the 32, 89-90 = iMac speakers.
// macOS calls the USB sockets "Channel 1" ... "Channel 64", so "Channel 37" is USB 37 of the 32.
// Outputs are known only as they were last SAVED: what is changed in Studio One and not saved yet cannot be seen here.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
export const DEVICE = 'StudioOne Inputs';
const PREFS = path.join(os.homedir(), 'Library/Application Support/PreSonus/Studio One 5/RecentDocuments.settings');

export function unzip(buf, wanted) { // only the named files; the list is at the end of a zip
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('not a .song');
  const out = {}; let p = buf.readUInt32LE(e + 16); for (let i = buf.readUInt16LE(e + 10); i > 0; i--) {
    const how = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), n = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + n); p += 46 + n + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    if (!wanted.includes(name)) continue; const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), data = buf.subarray(from, from + size); out[name] = (how ? zlib.inflateRawSync(data) : data).toString('utf8'); }
  return out;
}
const plain = (s) => (s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
const place = (n) => (n <= 24 ? { avb: n } : n <= 88 ? { usb: n - 24 } : { mac: n - 88 });
export function songOf(io, mixer) {
  const names = {}, tracks = {}, lanes = [];
  // Plain search from one channel to its end: a track with nine plug-ins has its input only after them. Until 2026-12-25 only the first 6000 signs were read, and such a track looked as if it had no input.
  const heads = [...mixer.matchAll(/<Audio([A-Z][a-z]+)Channel ([^>]*)>/g)];
  for (const [i, h] of heads.entries()) { const [, kind, attrs] = h, from = h.index + h[0].length, next = heads[i + 1]?.index ?? mixer.length, end = mixer.indexOf(`</Audio${kind}Channel>`, from), body = mixer.slice(from, end >= from && end < next ? end : next), id = /uid="([^"]*)"/.exec(body)?.[1]; if (id) names[id] = { kind, name: plain(/label="([^"]*)"/.exec(attrs)?.[1]) };
    const to = kind === 'Track' && /x:id="destination" objectID="(\{[^}]*\})/.exec(body)?.[1]; if (to) tracks[to] = (tracks[to] || 0) + 1; if (kind === 'Track') lanes.push({ name: names[id]?.name || '', take: /x:id="recordPort" objectID="(\{[^}]*\})/.exec(body)?.[1], to, armed: /recordArmed="1"/.test(body) }); }
  const mine = [...io.matchAll(/<AudioIOAssignment ([^>]*)>([\s\S]*?)<\/AudioIOAssignment>/g)].find((a) => a[1].includes(`deviceName="${DEVICE}"`)); if (!mine) return null;
  const [, a = '', b = ''] = mine[2].split(/<Attributes x:id="(?:inputs|outputs)">/), read = (t) => [...t.matchAll(/<PortAssignment name="([^"]+)"\s*(?:\/>|>([\s\S]*?)<\/PortAssignment>)/g)].filter((p) => ['Input', 'Output'].includes(names[p[1]]?.kind)).map((p, i) => ({ n: i + 1, name: names[p[1]].name, tracks: tracks[p[1]] || 0, uid: p[1],
    ports: [...(p[2] || '').matchAll(/key="(\w+)" value="[^"]*?(\d+)"/g)].map((q) => ({ leg: q[1], ...place(Number(q[2]) + 1) })) }));
  // A track names its input and its output by their inner number. in / out = which one in the lists above, 0 = none of them.
  const ins = read(a), outs = read(b), nth = (list, uid) => (uid && list.find((x) => x.uid === uid)?.n) || 0, rows = lanes.map((t, i) => ({ n: i + 1, name: t.name, in: nth(ins, t.take), out: nth(outs, t.to), armed: t.armed })); for (const x of [...ins, ...outs]) delete x.uid;
  return { ins, outs, tracks: rows };
}
export function readSong(file) { const z = unzip(fs.readFileSync(file), ['Devices/audioiomanager.xml', 'Devices/audiomixer.xml']); const s = songOf(z['Devices/audioiomanager.xml'] || '', z['Devices/audiomixer.xml'] || ''); return s && { ...s, name: path.basename(file, '.song'), savedAt: fs.statSync(file).mtimeMs }; }
// The songs opened last, as Studio One itself lists them. One saved after that list was written comes first.
export function recentSongs(prefs = PREFS) {
  let t, at; try { t = fs.readFileSync(prefs, 'utf8'); at = fs.statSync(prefs).mtimeMs; } catch { return []; }
  const list = []; for (const [, u] of t.matchAll(/url="file:\/\/([^"]*\.song)"/g)) { const f = plain(decodeURI(u.replace(/%(?![0-9a-f]{2})/gi, '%25'))); try { const s = fs.statSync(f); if (s.size && s.blocks) list.push({ f, m: s.mtimeMs }); } catch {} } // blocks 0 = only in the cloud: do not make Dropbox download it
  return list.map((x, i) => ({ ...x, k: x.m > at + 2000 ? -x.m : i })).sort((x, y) => x.k - y.k);
}
export class StudioWatch {
  constructor(onChange, prefs) { this.onChange = onChange; this.prefs = prefs; this.song = null; this.key = ''; }
  look() { // the last opened song that uses the device, or the one the person chose
    const list = recentSongs(this.prefs).slice(0, 6), key = [this.want, ...list.map((x) => x.f + x.m)].join('|'); if (key === this.key) return; this.key = key; const old = this.read || new Map(); this.read = new Map(); for (const x of list) { const k = x.f + x.m; let s = old.get(k); if (s === undefined) { try { s = readSong(x.f); } catch { s = null; } } this.read.set(k, s); } // each song is read once, until it is saved again
    const can = list.filter((x) => this.read.get(x.f + x.m)), pick = can.find((x) => x.f === this.want) || can[0], file = pick?.f, found = pick && this.read.get(pick.f + pick.m);
    this.files = can.map((x) => x.f); this.file = file; this.song = found ? { ...found, songs: can.map((x) => ({ name: path.basename(x.f, '.song'), dir: path.basename(path.dirname(x.f)), at: x.m, on: x.f === file })) } : null; this.onChange(this.song); }
  choose(i) { const f = this.files?.[i]; if (!f) return false; this.want = f; this.look(); return true; }
  start(sec = 15) { const go = () => { try { this.look(); } catch {} }; go(); this.timer = setInterval(go, sec * 1000); return this; }
  stop() { clearInterval(this.timer); }
}

// The person writes the way of the sound into the name of an input: "AVB" = straight from the 24R, "AVB>SR>SL32" = after AVB, SuperRack and the 32.
// The last word is the point where it is taken. Told by the user on 2026-12-23.
const POINT = { AVB: 'AVB', SR: 'SuperRack', SL32: /*=word*/'SL32' };
export function saidWay(name) { const m = /(?:^|[\s>])((?:AVB|SR|SL32)(?:\s*>\s*(?:AVB|SR|SL32))*)\s*$/i.exec(name || ''); if (!m) return null; const way = m[1].toUpperCase().split(/\s*>\s*/); return { way, raw: way.length === 1 && way[0] === 'AVB', words: way.length === 1 ? `directly from ${way[0] === 'AVB' ? '24R' : POINT[way[0]]}` : `after ${way.slice(0, -1).map((w) => POINT[w]).join(', ')} and ${POINT[way.at(-1)]}` }; }
// Does the socket agree with the name? null = nothing to compare.
export function wrongWay(x) { const s = saidWay(x.name); if (!s || !x.ports.length) return null; const usb = x.ports.every((p) => p.usb), avb = x.ports.every((p) => p.avb); return s.way.at(-1) === 'SL32' && !usb ? `the name says “${s.way.join('>')}”, but the input is ${avb ? 'directly from the 24R' : 'another'}` : s.raw && !avb ? 'the name says “AVB” (raw), but the input is from the SL32' : null; }

// Where on the 32 can Studio One be heard? A USB path is free when SuperRack does not send into it: two programs on one path are mixed together by macOS.
const SRC = { analog: 'the analog input', avb: 'the network', usb: 'USB', sd: 'the SD card' };
export function waysOf(c32, sr) {
  if (!c32) return []; const busy = {}; for (const r of (!sr?.error && sr?.racks) || []) for (const x of r.out) if (x.usb) busy[x.usb] = r.name || `rack ${r.rack}`;
  const line = (t, stereo) => { const usb = stereo ? [t.usb, t.usb2] : [t.usb]; const by = usb.map((k) => busy[k]).find(Boolean) || null; return { id: t.id, label: t.label, usb, stereo, by, now: SRC[t.src], ready: t.src === 'usb', mute: t.mute, sharing: usb.length }; };
  return [...(c32.returns || []).filter((r) => r.usb && r.usb2).map((r) => line({ ...r, id: `ret-${r.n}`, label: r.name }, true)), ...c32.channels.filter((c) => c.usb).map((c) => line({ ...c, id: `c32-${c.n}`, label: `channel ${c.n} ${c.name}` }, false))];
}
// The few that disturb nothing: Tape In, a channel that already listens to a free USB path, a channel that is off anyway.
export const best = (ways, c32) => { const free = ways.filter((w) => !w.by), n = (w) => c32.channels.find((c) => `c32-${c.n}` === w.id); return [...free.filter((w) => /tape/i.test(w.label)), ...free.filter((w) => !w.stereo && w.ready), ...free.filter((w) => !w.stereo && !w.ready && w.mute && /^(ch\.?|channel) ?\d+$/i.test(n(w)?.name || ''))].slice(0, 4).map((w) => w.id); };

// What has been recorded beside the song. Only names, sizes and times are looked at. For the length the first bytes of one file per take are read, never of a file that is only in the cloud (blocks 0).
const SOUND = /\.(wav|aiff?|w64|caf)$/i, SKIP = /^(\.|Cache$|History$|Media$)/;
export function bytesPerSecond(file) { let fd; try { fd = fs.openSync(file, 'r'); const b = Buffer.alloc(4096), n = fs.readSync(fd, b, 0, 4096, 0); if (b.toString('latin1', 0, 4) !== 'RIFF') return 0; for (let p = 12; p + 24 <= n; p += 8 + b.readUInt32LE(p + 4) + (b.readUInt32LE(p + 4) % 2)) if (b.toString('latin1', p, p + 4) === 'fmt ') return b.readUInt32LE(p + 16); return 0; } catch { return 0; } finally { if (fd !== undefined) fs.closeSync(fd); } }
export function recordings(dir, now = Date.now()) {
  const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
  const sounds = (d) => list(d).filter((x) => x.isFile() && SOUND.test(x.name)).flatMap((x) => { try { const f = path.join(d, x.name), s = fs.statSync(f); return [{ f, at: s.mtimeMs, size: s.size, here: s.blocks > 0 || !s.size }]; } catch { return []; } });
  const takes = []; for (const x of [...sounds(path.join(dir, 'Media')), ...sounds(dir)].sort((a, b) => b.at - a.at)) { const t = takes.at(-1); if (t && t.last - x.at < 60000) { t.files.push(x); t.last = x.at; } else takes.push({ at: x.at, last: x.at, files: [x] }); }
  const sum = (L) => L.reduce((n, x) => n + x.size, 0), folders = list(dir).filter((x) => x.isDirectory() && !SKIP.test(x.name)).map((x) => { const d = path.join(dir, x.name), L = [...sounds(d), ...sounds(path.join(d, 'Media'))]; return { name: x.name, files: L.length, size: sum(L), at: Math.max(0, ...L.map((y) => y.at)) }; }).filter((x) => x.files).sort((a, b) => b.at - a.at);
  return { folder: path.basename(dir), total: takes.length, folders, takes: takes.slice(0, 24).map((t) => { const big = [...t.files].sort((a, b) => b.size - a.size)[0], per = big.here ? bytesPerSecond(big.f) : 0; return { at: t.at, files: t.files.length, size: sum(t.files), sec: per ? Math.round(big.size / per) : null, cloud: t.files.filter((x) => !x.here).length, now: now - t.at < 15000 }; }) };
}
