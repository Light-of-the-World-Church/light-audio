// baseline.mjs: "everything works now" copies of all console settings, and what is different since then. Writes only its own files.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { kindOf, SOURCES } from './state.mjs';
const LABEL = { c32: 'SL32', r24: '24R' };
const WORD = { source: 'input', patch: 'output patch', clock: 'AVB clock', scene: /*=word*/'scene', mute: 'mute', phantom: '48V', gain: 'gain', name: /*=word*/'name', fader: /*=word*/'fader', tone: 'tone and dynamics' };
export const ORDER = ['source', 'patch', 'clock', 'scene', 'mute', 'phantom', 'gain', 'name', 'tone', 'fader'];
const value = (p, e) => { if (!e) return 'missing'; const v = e.value; if (/inputsrc$/.test(p)) return SOURCES[Math.round(v * 3)] ?? String(v); if (/_src2?$/.test(p) && e.range) { const n = Math.round(e.range.min + v * (e.range.max - e.range.min)) + 1; return n < 1 ? 'empty' : String(n); } if (/(mute|48v)$/.test(p)) return v ? 'on' : 'off'; if (typeof v === 'number') return String(Math.round((e.range ? e.range.min + v * (e.range.max - e.range.min) : v) * 100) / 100); return String(v ?? ''); };
const pack = (flat) => flat && Object.fromEntries([...flat].map(([k, e]) => [k, e.range ? { value: e.value, range: { min: e.range.min, max: e.range.max } } : { value: e.value }]));

export function compare(then, flats) {
  const out = []; let other = 0; const missing = [];
  for (const id of ['c32', 'r24']) {
    const a = then[id], b = flats[id]; if (!a || !b) { missing.push(LABEL[id]); continue; }
    const tone = new Map();
    for (const [p, e] of Object.entries(a)) { const n = b.get(p); if (!n || n.value === e.value) continue; const kind = kindOf(p); if (!kind) { other++; continue; }
      const x = value(p, e), y = value(p, n); if (x === y) continue; const strip = p.split('/').slice(0, 2).join('/'); const who = b.get(`${strip}/username`)?.value || (kind === 'patch' ? p.split('/')[1].replace('_src', '') : kind === 'scene' ? '' : strip);
      if (kind === 'tone') { tone.set(strip, { who, n: (tone.get(strip)?.n || 0) + 1 }); continue; }
      out.push({ kind, where: LABEL[id], who, what: WORD[kind], from: x, to: y }); }
    for (const t of tone.values()) out.push({ kind: 'tone', where: LABEL[id], who: t.who, what: WORD.tone, from: '', to: `${t.n} ${t.n === 1 ? 'setting' : 'settings'}` });
  }
  out.sort((x, y) => ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind)); return { changes: out, other, missing };
}
export class Baselines {
  constructor(dir) { this.dir = dir; }
  list() { try { return fs.readdirSync(this.dir).filter((f) => /^\d{4}-\d\d-\d\d_\d{6}\.json\.gz$/.test(f)).sort().reverse().map((f) => ({ id: f.slice(0, 17), at: `${f.slice(0, 10)} ${f.slice(11, 13)}:${f.slice(13, 15)}` })); } catch { return []; } }
  save(flats, t = new Date()) { if (!flats.c32 && !flats.r24) return null; fs.mkdirSync(this.dir, { recursive: true }); const p = (n) => String(n).padStart(2, '0'); const id = `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}_${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`;
    fs.writeFileSync(path.join(this.dir, `${id}.json.gz`), zlib.gzipSync(JSON.stringify({ at: t.toISOString(), c32: pack(flats.c32), r24: pack(flats.r24) }))); return id; }
  read(id) { if (!/^\d{4}-\d\d-\d\d_\d{6}$/.test(id || '')) return null; try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(this.dir, `${id}.json.gz`)))); } catch { return null; } }
}
