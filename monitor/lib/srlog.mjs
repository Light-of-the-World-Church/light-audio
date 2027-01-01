// srlog.mjs: what SuperRack writes by itself about every action, read at the moment it is written. The file is only read; nothing in SuperRack is switched or asked.
// It writes: which plugin is opened, on and off, added, removed, moved, the input and the output of a rack at every step, mute, snapshots, starts.
// It does not write what a knob inside a plugin was turned to. That is seen in the session, saved every few minutes (superrack.mjs); here is only when the plugin was open.
import fs from 'node:fs'; import os from 'node:os'; 

export const LOG = os.homedir() + '/Library/Logs/Waves Audio/SuperRack PerformerApplication.log';
const LINE = /^(\d{4})-([A-Z][a-z]{2})-(\d\d) (\d\d):(\d\d):(\d\d)\.(\d{3})\d* @\[[^\]]*\] \[[^\]]*\] \[\w+\] \[[^\]]*\] @\[[^\]]*\] \[[^\]]*\] (.*?)(?: @\[[^\]]*\])?\s*$/;
const SAYS = [
  [/^(.+?) plugin (.+) slot (\d+) select$/, (m) => ({ what: 'open', rack: m[1], plug: m[2], slot: +m[3] })],
  [/^(.+?) plugin (.+) slot (\d+) IN (on|off)$/, (m) => ({ what: 'in', rack: m[1], plug: m[2], slot: +m[3], on: m[4] === 'on' })],
  [/^(.+?) add plugin (.+) to slot (\d+)$/, (m) => ({ what: 'add', rack: m[1], plug: m[2], slot: +m[3] })],
  [/^(.+?) remove plugin (.+) from slot (\d+)$/, (m) => ({ what: 'remove', rack: m[1], plug: m[2], slot: +m[3] })],
  [/^(.+?) move plugin (.+) from slot (\d+) to slot (\d+)$/, (m) => ({ what: 'move', rack: m[1], plug: m[2], from: +m[3], slot: +m[4] })],
  [/^Set (.+) MUTE (on|off)$/, (m) => ({ what: 'mute', rack: m[1], on: m[2] === 'on' })],
  [/^Set (.+) (output|input) gain to (-?[\d.]+|-inf)$/, (m) => ({ what: m[2] === 'output' ? 'out' : 'gain', rack: m[1], to: m[3] })],
  [/^Top Bar: select rack (\d+)$/, (m) => ({ what: 'rack', n: +m[1] })],
  [/^SceneRecall (started|finished)\. Scene index: \d+\. Scene name: "(.*)"$/, (m) => ({ what: m[1] === 'started' ? 'recall' : 'recalled', name: m[2] })],
  [/^Store snapshot \d+ "(.*)"$/, (m) => ({ what: 'store', name: m[1] })],
  [/^Application Installation Date/, () => ({ what: 'start' })],
  [/^Started loading session /, () => ({ what: 'load' })], [/^Finished loading session /, () => ({ what: 'loaded' })],
];
export function readLine(line) { const m = LINE.exec(line); if (!m) return null; const t = Date.parse(`${m[2]} ${m[3]} ${m[1]} ${m[4]}:${m[5]}:${m[6]}`) + +m[7]; for (const [re, f] of SAYS) { const x = re.exec(m[8]); if (x) return { t, ...f(x) }; } return null; }

const CALM = 6000, MOST = 4e6, BACK = 3e5; // a line in the diary when nothing more was done with the same thing for 6 s; at most 4 MB at once; how much is read back at the start
const hm = (t) => new Date(t).toTimeString().slice(0, 5);
export class SuperRackLog {
  constructor(file = LOG, names = () => []) { Object.assign(this, { file, names, at: null, rest: Buffer.alloc(0), quiet: 0, last: new Map(), opened: [], done: [], out: new Map(), gain: new Map(), wait: new Map() }); }
  // What was added to the file since the last time. The first time only what is needed to know the present is read, and since: the starts after it are told.
  #lines(since) {
    let size; try { size = fs.statSync(this.file).size; } catch { return []; } const first = this.at === null; if (first) this.at = Math.max(0, size - (since === null ? BACK : MOST)); if (size < this.at) { this.at = 0; this.rest = Buffer.alloc(0); } if (size === this.at) return [];
    let cut = first && this.at > 0; if (size - this.at > MOST) { this.at = size - MOST; this.rest = Buffer.alloc(0); cut = true; }
    const b = Buffer.alloc(size - this.at), fd = fs.openSync(this.file, 'r'); let n; try { n = fs.readSync(fd, b, 0, b.length, this.at); } finally { fs.closeSync(fd); } this.at += n;
    const all = Buffer.concat([this.rest, b.subarray(0, n)]), end = all.lastIndexOf(10); this.rest = Buffer.from(all.subarray(end + 1)); const L = end < 0 ? [] : all.subarray(0, end).toString('utf8').split('\n'); return cut ? L.slice(1) : L;
  }
  // Returns { acts: what somebody did, lines: [[text, time]] for the diary, starts: the starts of SuperRack since `since`, only the first time }.
  poll(now = Date.now(), since = null) {
    const first = this.at === null, acts = [], starts = []; let L; try { L = this.#lines(since); } catch { L = []; }
    for (const s of L) { const a = readLine(s); if (!a) continue; const level = this.#level(a), before = level?.get(a.rack), told = this.#take(a); if (first && a.what === 'start' && since !== null && a.t > since) starts.push(a.t); if (!told) continue; if (first && !(since !== null && a.t > since)) continue; if (level) a.was = before; acts.push(a); if (!first) this.#queue(a); }
    const lines = []; for (const [k, w] of this.wait) if (now - w.last > CALM || now < w.last - 60000) { this.wait.delete(k); const text = say(w); if (text) lines.push([text, w.t]); } return { acts, lines, starts };
  }
  #level(a) { return a.what === 'out' ? this.out : a.what === 'gain' ? this.gain : null; } // what the output or the input of each rack stands at
  // Remembers the present. False = nobody did it: at a start and at a recalled snapshot SuperRack tells everything it sets.
  #take(a) {
    if (a.what === 'start' || a.what === 'load') { this.quiet = a.t + 60000; return a.what === 'start'; } if (a.what === 'loaded' || a.what === 'recalled') { this.quiet = a.t + (a.what === 'loaded' ? 3000 : 300); return false; }
    if (a.what === 'open' || a.what === 'add') { this.last.set(a.rack, a); this.#front(a); } else if (a.what === 'rack') { const rack = this.names()[a.n - 1], p = this.last.get(rack); this.#front(p ? { ...p, t: a.t } : { t: a.t, rack }); return false; }
    const level = this.#level(a); if (level) { const same = level.get(a.rack) === a.to; level.set(a.rack, a.to); if (same) return false; }
    if (a.what === 'recall') { this.quiet = a.t + 10000; this.done.push(a); return true; } if (a.t < this.quiet) return false; if (a.what !== 'open') this.done.push(a); if (this.done.length > 2000) this.done.splice(0, 1000); return true;
  }
  #front(p) { const w = this.opened.at(-1); if (w && w.rack === p.rack && w.slot === p.slot && w.plug === p.plug) return; if (w) w.to = p.t; this.opened.push({ rack: p.rack, plug: p.plug, slot: p.slot, from: p.t, to: null }); if (this.opened.length > 2000) this.opened.splice(0, 1000); }
  #queue(a) { if (a.what === 'open' || a.what === 'rack') return; const k = `${a.what}|${a.rack ?? ''}|${a.plug ?? a.name ?? ''}`, w = this.wait.get(k); if (w) { w.last = a.t; w.n++; w.a = { ...a, was: w.a.was }; } else this.wait.set(k, { t: a.t, last: a.t, n: 1, a }); }
  // When a plugin was the open one between two savings of the session: “18:50–18:52”. Empty if it was not seen open.
  when(rack, plug, from, to) { const L = this.opened.filter((o) => o.rack === rack && o.plug === plug && o.from < to && (o.to ?? Infinity) > from); if (!L.length) return ''; const a = hm(Math.max(from, L[0].from)), b = hm(Math.min(to, L.at(-1).to ?? to)); return a === b ? a : `${a}–${b}`; }
  // Was this already told from here, so that the comparison of the savings does not tell it a second time?
  told(what, rack, plug, from, to) { return this.done.some((a) => a.t > from && a.t <= to && what.includes(a.what) && (rack === null || (a.rack === rack && a.plug === plug))); }
}
function say({ a, n }) {
  switch (a.what) {
    case 'in': return n > 1 ? (a.on ? `${a.rack}: ${a.plug} switched on and off ${n} times, now it is on` : `${a.rack}: ${a.plug} switched on and off ${n} times, now it is off`) : a.on ? `${a.rack}: ${a.plug} switched on` : `${a.rack}: ${a.plug} switched off`;
    case 'add': return `${a.rack}: ${a.plug} added`;
    case 'remove': return `${a.rack}: ${a.plug} removed`;
    case 'move': return `${a.rack}: ${a.plug} moved to place ${a.slot}`;
    case 'mute': return a.on ? `${a.rack}: muted in SuperRack` : `${a.rack}: mute off in SuperRack`;
    case 'out': return a.was === a.to ? null : a.was === undefined ? `${a.rack}: the output is at ${a.to} dB` : `${a.rack}: the output ${a.was} → ${a.to} dB`;
    case 'gain': return a.was === a.to ? null : a.was === undefined ? `${a.rack}: the input gain is at ${a.to} dB` : `${a.rack}: the input gain ${a.was} → ${a.to} dB`;
    case 'recall': return `snapshot “${a.name}” recalled`;
    case 'store': return `snapshot “${a.name}” stored`;
    default: return null;
  }
}
