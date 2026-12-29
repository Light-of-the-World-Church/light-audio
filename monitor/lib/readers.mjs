// readers.mjs: runs the readers from readers/, one file for each kind of device that the program itself does not know. The contract is in readers/README.md.
// A reader only tells: what it says is cleaned here, and if it breaks, its device becomes “I do not know” and everything else goes on.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
export const FOLDER = path.join(import.meta.dirname, '../readers');
const word = (x, n) => (typeof x === 'string' || typeof x === 'number' ? String(x).slice(0, n) : ''), LEVELS = ['ok', 'warn', 'crit', 'unknown'];
export function clean(s) { if (!s || typeof s !== 'object') return { level: 'unknown', say: '', channels: [] };
  const channels = (Array.isArray(s.channels) ? s.channels : []).slice(0, 256).filter((c) => c && Number.isInteger(c.n)).map((c) => ({ n: c.n, name: word(c.name, 60), ...(typeof c.mute === 'boolean' && { mute: c.mute }), ...(Number.isFinite(c.db) && { db: Math.round(c.db * 10) / 10 }) }));
  return { level: s.online !== true ? 'unknown' : LEVELS.includes(s.level) ? s.level : 'ok', say: word(s.say, 200), channels }; }
export async function findReaders(dir = FOLDER) { const by = {}, bad = []; let files = []; try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs')); } catch {}
  for (const f of files) try { const m = await import(pathToFileURL(path.join(dir, f))); if (!Array.isArray(m.cards) || typeof m.start !== 'function') throw new Error('it has no “cards” or no “start”'); for (const c of m.cards) by[c] = m; } catch (e) { bad.push({ file: f, why: e.message }); } return { by, bad }; }
// ids = the devices of the topology that the pages were not drawn for. An address is taken only from site.json, so that it never gets into a file that people share.
export class Readers {
  constructor({ devices = {}, ids = [], hosts = {}, by = {}, change = () => {}, note = () => {} }) { Object.assign(this, { devices, ids, hosts, by, change, note, state: {}, stops: [] }); }
  start() { const mine = this.turn = {}; for (const id of this.ids) { const r = this.by[this.devices[id]?.card]; if (!r) continue; const tell = (s) => { if (this.turn !== mine) return; const next = { ...clean(s), at: Date.now() }, was = this.state[id]; this.state[id] = next; if (was?.level !== next.level || was?.say !== next.say) this.note(id, `${next.level === 'unknown' ? 'I do not see it' : 'I see it'}${next.say ? `: ${next.say}` : ''}`); this.change(); };
    const broke = (e) => tell({ online: false, say: `The reader stopped: ${e?.message || e}` });
    try { Promise.resolve(r.start({ id, host: this.hosts[id] || null, tell, broke })).then((stop) => { if (typeof stop !== 'function') return; if (this.turn === mine) this.stops.push(stop); else stop(); }, broke); } catch (e) { broke(e); } } return this; }
  stop() { this.turn = null; for (const s of this.stops.splice(0)) try { s(); } catch {} for (const s of Object.values(this.state)) Object.assign(s, { level: 'unknown', say: '' }); }
}
