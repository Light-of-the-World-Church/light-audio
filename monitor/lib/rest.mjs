// rest.mjs: the watching can be stopped with a button while the program goes on. The last picture stays, on the screen and in one local file,
// so that it is there even after the program or the Mac starts again. Nothing here talks to a console.
import fs from 'node:fs'; import path from 'node:path';
const KEEP = ['c32', 'r24', 'mac', 'sr', 'song'];
export class Rest {
  constructor(file) { this.file = file; this.off = null; this.saved = null; try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); if (o.off?.at) { this.off = o.off; this.saved = o; } } catch {} }
  // now = the last state, flats = every parameter of each console (already without private ones)
  stop(by, now, flats, levels = null, t = Date.now()) {
    this.off = { at: t, by: String(by).slice(0, 40) }; const o = { off: this.off, levels, now: Object.fromEntries(KEEP.map((k) => [k, now[k] ?? null])), flats: Object.fromEntries(Object.entries(flats).map(([k, f]) => [k, f ? [...f].filter(([, e]) => ['number', 'string', 'boolean'].includes(typeof e.value)) : null])) };
    try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file + '.new', JSON.stringify(o)); fs.renameSync(this.file + '.new', this.file); } catch (e) { this.error = e.code || e.message; } return this.off;
  }
  // What was on the screen when it was stopped. Used only when the program starts while the watching is off.
  picture() { const o = this.saved; this.saved = null; return o?.now ? { now: o.now, levels: o.levels || null, flats: Object.fromEntries(Object.entries(o.flats || {}).map(([k, f]) => [k, f ? new Map(f) : null])) } : null; }
  start(t = Date.now()) { const min = this.off ? Math.max(1, Math.round((t - this.off.at) / 60000)) : 0; this.off = null; this.saved = null; try { fs.rmSync(this.file, { force: true }); } catch {} return min; }
}
export const long = (min) => (min < 60 ? `${min} min` : min < 2880 ? `${Math.floor(min / 60)} h${min % 60 ? ` and ${min % 60} min` : ''}` : `${Math.round(min / 1440)} days`);
