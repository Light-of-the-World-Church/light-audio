// pretend.mjs: two consoles made from saved snapshots, for trying the live mode (stop, start, a console that goes away) without touching the real ones.
// Used only with --pretend, which needs its own --data folder. Opens no connection at all.
import { EventEmitter } from 'node:events'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { flatten, dropPrivate, consoleModel } from './state.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), dated = (d) => { try { return fs.readdirSync(d).some((f) => /^\d{4}-/.test(f)); } catch { return false; } }, DIR = [process.argv.includes('--demo') ? '' : path.join(HERE, '../../snapshots'), path.join(HERE, '../replay/snapshots')].find(dated), NAME = { c32: /^studiolive32_.*\.json$/, r24: /^studiolive24r_.*\.json$/ };
const last = (id) => fs.readdirSync(DIR).filter((d) => /^\d{4}-/.test(d)).flatMap((d) => fs.readdirSync(path.join(DIR, d)).filter((f) => NAME[id].test(f)).map((f) => path.join(DIR, d, f))).sort().at(-1);
const PLAY = process.argv[process.argv.indexOf('--data') + 1] || '';
const saved = (id) => dropPrivate(flatten(JSON.parse(fs.readFileSync(last(id), 'utf8')).state.internal)); export const modelOf = (id) => consoleModel(saved(id), id);
export let made = 0;
export class ConsoleLink extends EventEmitter {
  constructor({ id }) { super(); Object.assign(this, { id, flat: new Map(), online: false, stopped: false }); made++; }
  setHost() {}
  start() { this.timer = setTimeout(() => { if (this.stopped) return; this.flat = saved(this.id); this.off = false; this.play(); if (!this.off) { this.online = true; this.emit('online'); }
    let n = 0; this.beat = setInterval(() => { n++; if (n % 20 === 0) this.play(); if (!this.online) return; const wave = (i) => (this.quiet ? 0 : Math.round(9000 * (1 + Math.sin(n / 9 + i)))); this.emit('levels', { 0: Array.from({ length: 32 }, (_, i) => (i < 18 ? wave(i) : i === 28 && this.bpm && (Date.now() * this.bpm / 60000) % 1 < .12 ? 26000 : 0)), 2: Array.from({ length: 32 }, (_, i) => (i < 18 && i !== 5 ? wave(i) : 0)), 6: Array.from({ length: 32 }, (_, i) => (i < 18 && i !== 5 ? wave(i) / 2 : 0)), 1797: [wave(1), wave(2)] }); }, 50); }, 300); return this; }
  // play-c32.json or play-r24.json in the --data folder ({path: value}) moves settings of the pretended console, as if a person had done it. "power": false or true switches it off and on, "quiet": true = nobody plays.
  play() { let t = ''; try { t = fs.readFileSync(path.join(PLAY, `play-${this.id}.json`), 'utf8'); } catch {} if (!t || t === this.played) return; this.played = t; for (const [p, to] of Object.entries(JSON.parse(t))) { if (p === 'click') { this.bpm = to; continue; } if (p === 'power') { this.off = !to; if (this.beat && this.online === !to) { this.online = !!to; this.emit(to ? 'online' : 'offline', 'the connection was lost'); } continue; } if (p === 'quiet') { this.quiet = to; continue; } const old = this.flat.get(p); if (!old) continue; this.flat.set(p, { ...old, value: to }); if (this.online) this.emit('change', { path: p, from: old.value, to }); } }
  async stop() { this.stopped = true; clearTimeout(this.timer); clearInterval(this.beat); this.online = false; }
}
export const listenForConsoles = () => () => {}, neighbours = async () => [];
// Studio One played by a small file in the --data folder (daw.json); without the file nobody answers. The real one is never contacted.
export class DawLink extends EventEmitter {
  constructor({ file } = {}) { super(); Object.assign(this, { file, online: false, was: '' }); }
  start() { this.timer = setInterval(() => { let t = ''; try { t = fs.readFileSync(this.file, 'utf8'); } catch {} if (t === this.was) return; this.was = t; this.online = !!t; if (t) this.emit('state', JSON.parse(t)); else this.emit('offline'); }, 300); return this; }
  refresh() { return false; }
  stop() { clearInterval(this.timer); this.online = false; }
}
