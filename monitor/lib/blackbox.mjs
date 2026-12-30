// blackbox.mjs: one line of signal levels a second, so that "before" can be compared with "after". Numbers only, never sound.
// Allowed by the user on 2026-12-23. Kept on this Mac (not in Dropbox): one file a day, older days are packed with gzip, nothing is deleted.
//
// Line: { t: ms, a: 24R inputs, b: 32 inputs, c: 32 after the fader, r / m: main of the 24R / the 32 }. The loudest moment of that second.
// Each level is 2 characters: tenths of a dB + 1000 in base 64, "AA" = no signal. Silent channels at the end are left out.
// n = how many level packets came in that second from [the 24R, the 32]; about 20 is normal, less = packets lost or not sent.
// A console that sent nothing has no key at all: that is "unknown", not "silent". In a quiet hall one line in 10 s is enough.
// { t, names: { r24: [...], c32: [...] } } is written at the start of a day and when a name changes.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { SIGNAL } from './levels.mjs';
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', BACK = Object.fromEntries([...ABC].map((c, i) => [c, i]));
const one = (v) => { const q = v > 0 ? Math.max(1, Math.round(200 * Math.log10(v / 65535)) + 1000) : 0; return ABC[q >> 6] + ABC[q & 63]; };
export const pack = (row) => row.map(one).join('').replace(/(AA)+$/, (z, _, at) => (at % 2 ? z.slice(0, 1) : ''));
export const unpack = (s, i) => { const q = s && s.length > 2 * i + 1 ? BACK[s[2 * i]] * 64 + BACK[s[2 * i + 1]] : 0; return q ? (q - 1000) / 10 : null; }; // dB, null = no signal
const MAIN = 7 * 256 + 5, SETS = { r24: { a: 0 }, c32: { b: 0, c: 6 } }, MAINS = { r24: 'r', c32: 'm' };
export const day = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

// A day as it was written: the packed part, then what was written after the packing (the last second of a day is sometimes saved only at the next start).
export function dayText(dir, name) { const p = path.join(dir, `${name}.jsonl`), get = (f) => { try { return f(); } catch { return ''; } }; return get(() => zlib.gunzipSync(fs.readFileSync(p + '.gz')).toString()) + get(() => fs.readFileSync(p, 'utf8')); }

export class BlackBox {
  constructor(dir) { this.dir = dir; this.top = {}; this.sec = 0; this.lines = []; this.count = {}; this.names = ''; this.file = ''; this.since = null; this.quietAt = 0; this.bytes = 0; this.error = null; }
  add(id, g, t = Date.now()) { // about 20 frames a second from each console; only the loudest value of the second is kept
    const s = Math.floor(t / 1000); if (this.sec && s !== this.sec) this.close(); this.sec = s; this.count[id] = (this.count[id] || 0) + 1; const keep = (k, v) => { const w = this.top[k] ??= []; for (let i = 0; i < v.length && i < 32; i++) if (!(w[i] >= v[i])) w[i] = v[i]; for (let i = 0; i < w.length; i++) w[i] ??= 0; };
    for (const [k, stage] of Object.entries(SETS[id])) keep(k, g[stage] || []); keep(MAINS[id], [Math.max(0, ...(g[MAIN] || []))]);
  }
  close() {
    const t = this.sec * 1000, w = this.top, n = [this.count.r24 || 0, this.count.c32 || 0]; this.top = {}; this.count = {}; if (!Object.keys(w).length) return;
    const quiet = ![...(w.a || []), ...(w.b || [])].some((v) => v >= SIGNAL); if (quiet && this.quietAt && t - this.quietAt < 10000) return; this.quietAt = quiet ? t : 0;
    this.since ??= t; this.lines.push([t, JSON.stringify({ t, n, ...Object.fromEntries(Object.entries(w).map(([k, v]) => [k, pack(v)])) })]);
  }
  name(r24, c32, t = Date.now()) { const n = JSON.stringify({ r24, c32 }); if (n === this.names) return; this.names = n; this.lines.push([t, `{"t":${t},"names":${n}}`]); }
  flush() {
    if (!this.lines.length) return; const lines = this.lines.splice(0);
    try { fs.mkdirSync(this.dir, { recursive: true });
      for (const [t, text] of lines) { const f = path.join(this.dir, `${day(t)}.jsonl`); if (f !== this.file) { this.write(); this.file = f; if (this.names && !text.includes('"names"') && !fs.existsSync(f)) this.hold = `{"t":${t},"names":${this.names}}\n`; } this.hold = (this.hold || '') + text + '\n'; }
      this.write(); this.error = null;
    } catch (e) { this.error = e.code || e.message; this.hold = ''; } // a full disk must never stop the monitor
  }
  write() { if (!this.hold) return; fs.appendFileSync(this.file, this.hold); this.bytes += this.hold.length; this.hold = ''; }
  packOld(t = Date.now()) { // days before today: the packed file is read back and compared before the plain one goes
    let list = []; try { list = fs.readdirSync(this.dir).filter((f) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f) && f.slice(0, 10) < day(t)); } catch { return; }
    for (const f of list) { const p = path.join(this.dir, f); try { const old = fs.existsSync(p + '.gz') ? zlib.gunzipSync(fs.readFileSync(p + '.gz')) : Buffer.alloc(0), raw = Buffer.concat([old, fs.readFileSync(p)]), tmp = p + '.new'; fs.writeFileSync(tmp, zlib.gzipSync(raw)); if (zlib.gunzipSync(fs.readFileSync(tmp)).equals(raw)) { fs.renameSync(tmp, p + '.gz'); fs.unlinkSync(p); } else fs.unlinkSync(tmp); } catch (e) { this.error = e.code || e.message; } }
  }
  // want: ['a23', 'b11', 'm1']. Returns at most `points` rows [t, level...]: the loudest of each step; null = no signal, and a time with no data has no row.
  read(from, to, want, points = 600) {
    this.flush(); const step = Math.max(1000, Math.ceil((to - from) / points / 1000) * 1000), rows = new Map(); let names = null;
    for (let d = new Date(from).setHours(12, 0, 0, 0); day(d) <= day(to); d += 864e5) {
      const p = path.join(this.dir, `${day(d)}.jsonl`); const text = dayText(this.dir, day(d)); if (!text) continue;
      for (const l of text.split('\n')) { const t = Number(l.slice(5, 18)); if (!t || t > to) continue; if (t < from && !l.includes('"names"')) continue; let o; try { o = JSON.parse(l); } catch { continue; } if (o.names) { names = o.names; continue; }
        const at = from + Math.floor((t - from) / step) * step, r = rows.get(at) || rows.set(at, [at, ...want.map(() => undefined)]).get(at); want.forEach((k, i) => { const s = o[k[0]]; if (s === undefined) return; const v = unpack(s, Number(k.slice(1)) - 1); if (r[i + 1] === undefined || (v !== null && !(r[i + 1] >= v))) r[i + 1] = v; }); }
    }
    return { step, names, want, rows: [...rows.values()].map((r) => r.map((v) => (v === undefined ? 'no data' : v))) };
  }
}
