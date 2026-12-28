// remind.mjs: the band plays, but Studio One does not record. Said after a minute and again while the playing goes on, until somebody records or says "not today".
// Learned on 2026-12-25: Studio One crashed before the service and the whole service went by without a recording.
// It only tells. It never starts a recording and never touches Studio One.
import fs from 'node:fs'; import path from 'node:path';
import { groupsOf } from './levels.mjs'; import { day } from './blackbox.mjs';

// Who plays now and is let into the Main. One name counts once (left and right, two channels from one microphone), so a preacher with a piano under them is two, not a band.
export function bandOf({ trace, c32, L24 }) {
  if (!c32 || !L24?.full) return []; const mics = new Set(), names = new Map();
  for (const x of trace) { const a = x.stageCh && L24.ch[x.stageCh - 1]; if (!a?.playing || !a.strong || x.mute || !(x.fader > 0) || mics.has(x.stageCh)) continue;
    const c = c32.channels[x.n - 1]; if (!c.toMain && !groupsOf(c32, x.n).some((g) => !g.mute)) continue; mics.add(x.stageCh); const name = x.name || String(x.n); names.set(name.trim().toLowerCase(), name); }
  return [...names.values()];
}

export class RecordReminder {
  // wait = how long it must play; gap = a pause that starts the count again; again = how soon it is repeated, three times; after that every rare; calm = so long without playing and it is over
  constructor(file, { wait = 60000, gap = 30000, again = 180000, rare = 600000, calm = 900000, band = 3 } = {}) { Object.assign(this, { file, wait, gap, again, rare, calm, band, until: 0 }); this.day = null; try { this.day = JSON.parse(fs.readFileSync(file, 'utf8')).day || null; } catch {} this.clear(); }
  clear() { this.since = 0; this.last = 0; this.due = null; this.told = 0; }
  #save() { if (!this.file) return; try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file + '.new', JSON.stringify({ day: this.day })); fs.renameSync(this.file + '.new', this.file); } catch {} }
  skipped(t = Date.now()) { return this.day === day(t); }
  later(ms = 1800000, t = Date.now()) { this.until = t + ms; this.clear(); } // "not now", so that a rehearsal does not switch it off for the service
  skip(on, t = Date.now()) { this.until = 0; this.day = on ? day(t) : null; this.clear(); this.#save(); }
  // band = names from bandOf; writing = how many files grow (null = not known); looked = when the files were looked at; studio = is Studio One running
  update({ band = [], writing = null, looked = 0, studio = false }, t = Date.now()) {
    if (writing > 0) { if (this.day) this.skip(false); this.until = 0; this.clear(); return null; } // somebody records after all: from now on a stop matters again
    if (this.skipped(t) || t < this.until) { this.clear(); return null; }
    const plays = band.length >= this.band;
    if (plays) { if (!this.since || (!this.due && t - this.last > this.gap)) this.since = t; this.last = t; }
    if (this.due) { if (t - this.last > this.calm) { this.clear(); return null; } if (plays && t - this.told >= (this.due.turn < 4 ? this.again : this.rare)) { this.told = t; this.due = { ...this.due, turn: this.due.turn + 1 }; } if (this.due.studio !== studio) this.due = { ...this.due, studio }; return this.due; }
    // The files must have been looked at after a whole minute of playing: a recording that began together with the song is not missed.
    if (plays && writing === 0 && t - this.since >= this.wait && looked - this.since >= this.wait) { this.told = t; this.due = { since: this.since, names: band.slice(0, 6), studio, turn: 1 }; }
    return this.due;
  }
}
