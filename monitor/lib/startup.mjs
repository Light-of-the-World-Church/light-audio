// startup.mjs: the system is being switched on. What is not on yet is then no trouble, it is the next step. So the program waits for it, says what has come and when, and remembers how long it usually takes.
// Learned on 2027-01-02: 27 minutes before a service the SL32 was switched on, and the program at once cried about SuperRack, about the 24R and about a clock, although everything came by itself in its time.
// Nothing here talks to a device. It looks at what the others have seen and at the hours of the services (site.json).
import fs from 'node:fs'; import path from 'node:path'; import { nextService } from './talk.mjs';
const MIN = 60000;
const NAME = { c32: 'SL32', r24: '24R', clock: 'Clock of the 24R', avb: 'AVB to the Mac', usb: 'USB to the SL32', sr: 'SuperRack' };
const AFTER = { clock: 'r24', avb: 'r24', usb: 'c32' }; // these come by themselves after the other; the rest is switched on by a person
const STEP = [[/^offline-c32$/, 'c32'], [/^offline-r24$/, 'r24'], [/^clock-r24$/, 'clock'], [/^avb-(streams|errors)$/, 'avb'], [/^(usb-missing|sr3-missing|rate)$/, 'usb'], [/^superrack-off$/, 'sr']];
const stepOf = (id) => STEP.find(([re]) => re.test(id))?.[1];
const NODE = { c32: ['c32'], r24: ['r24'], clock: ['r24'], avb: ['avb'], usb: ['usb', 'mac'], sr: ['sr'] }; // the same steps in the chain of the sound
const hm = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
// Which steps there are in this building. places = null: all five devices.
export const stepsFor = (places, names = {}) => Object.keys(NAME).filter((k) => { const has = (...p) => !places || p.every((x) => places.has(x)); return { c32: has('c32'), r24: has('r24'), clock: has('r24'), avb: has('r24', 'mac'), usb: has('c32', 'mac') && !!names.usb, sr: has('sr') }[k]; });

export class Startup {
  // patience = so long without a new step and it is no longer a switching on; parts = before a service everything must be on; early = before a service something must be on;
  // off = so long nothing is seen and it was switched off; settle = the first connecting of the program itself; still = so long nobody plays and it is quiet; blink = a connection that comes back so soon was never lost for a person
  constructor(file, services, need, { patience = 20 * MIN, parts = 10 * MIN, early = 20 * MIN, off = 3 * MIN, settle = 40000, still = 2 * MIN, blink = 20000 } = {}) {
    Object.assign(this, { file, services, need, patience, parts, early, off, settle, still, blink, born: 0, phase: null, on: {}, from: {}, lost: {}, played: null, list: [] }); this.#clear(0);
    try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); this.list = Array.isArray(o.list) ? o.list : []; this.before = o.state || null; } catch {}
  }
  #clear(t) { Object.assign(this, { since: t, last: t, at: {}, ready: 0, hall: 0, halted: false, gone: 0 }); }
  #save() {
    if (this.phase === 'starting' || this.ready) { const one = { at: this.since, steps: { ...this.at }, ready: this.ready || null, hall: this.hall || null, service: this.service?.start || null }, i = this.list.findIndex((x) => x.at === this.since); if (this.since) { if (i >= 0) this.list[i] = one; else this.list.push(one); } this.list = this.list.slice(-60); }
    if (!this.file) return; const { phase, since, last, at, ready, hall, halted } = this; try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file + '.new', JSON.stringify({ state: { phase, since, last, at, ready, hall, halted, seen: this.t }, list: this.list }, null, 1)); fs.renameSync(this.file + '.new', this.file); } catch {}
  }
  again() { this.born = 0; this.before = { phase: this.phase, since: this.since, last: this.last, at: this.at, ready: this.ready, hall: this.hall, halted: this.halted, seen: this.t }; this.phase = null; this.on = {}; this.from = {}; } // the watching was stopped and begins again
  missing() { return this.need.filter((k) => !this.on[k]); }
  near(t = this.t) { const s = this.service; return !!s && t >= s.start - this.parts && t < s.end; }

  // seen: { c32, r24, clock, avb, usb, sr: true, false or null = not known yet, hall: when the Main last came through, playing: somebody plays now, null = no levels }. Gives the lines for the diary.
  update(seen, t = Date.now()) {
    const say = []; if (!this.need.length) return say; this.t = t; this.born ||= t; this.service = nextService(this.services, t); if (seen.playing === null || seen.playing === undefined) this.played = null; else if (seen.playing) this.played = t; else this.played ??= 0;
    for (const k of this.need) { const v = seen[k] === true; if (v && !this.on[k]) this.from[k] = t; if (!v && this.on[k]) this.lost[k] = t; this.on[k] = v; }
    const any = ['c32', 'r24', 'sr'].some((k) => this.on[k]), all = !this.missing().length;
    if (!this.phase) { // the program itself has just started: first it connects
      const b = this.before; if (!all && t - this.born < this.settle) return say; this.before = null;
      if (b?.phase && b.phase !== 'rest' && any && t - b.seen < 12 * 60 * MIN) Object.assign(this, { phase: b.phase, since: b.since, last: b.phase === 'starting' ? t : b.last, at: b.at || {}, ready: b.ready, hall: b.hall, halted: b.halted });
      else { this.#clear(0); this.phase = !any ? 'rest' : all ? 'on' : 'starting'; if (this.phase === 'starting') { this.since = this.last = this.born; } }
    } else if (this.phase === 'rest' && any) { this.#clear(t); this.phase = 'starting'; say.push(`It began with ${this.need.filter((k) => ['c32', 'r24', 'sr'].includes(k) && this.on[k]).map((k) => NAME[k]).join(', ')}.${this.soon(t) ? ` The service is at ${hm(this.service.start)}.` : ''}`); this.#save(); }
    if (this.phase === 'rest') return say;
    if (!any) { this.gone ||= t; if (t - this.gone >= this.off) { say.push(`Everything is off since ${hm(this.gone)}.`); this.phase = 'rest'; this.#save(); this.#clear(0); } return say; } this.gone = 0;
    let step = false; if (this.phase === 'starting' || !this.ready) for (const k of this.need) if (this.on[k] && !this.at[k]) { this.at[k] = t; this.last = t; step = true; }
    if (all && !this.ready && this.since) { const min = Math.round((t - this.since) / MIN); this.ready = t; this.phase = 'on'; this.halted = false; step = true; say.push(`Everything is on${min ? ` after ${min} min` : ''}: ${this.need.map((k) => `${NAME[k]} ${hm(this.at[k])}`).join(', ')}.`); }
    else if (this.phase === 'starting' && all) { this.phase = 'on'; step = true; }
    else if (this.phase === 'starting' && !this.near(t) && t - this.last >= this.patience) { this.phase = 'on'; this.halted = true; step = true; say.push(`Only a part is on. Not on: ${this.missing().map((k) => NAME[k]).join(', ')}.`); }
    if (seen.hall > this.since && !this.hall && this.since && this.on.c32 && this.on.r24) { this.hall = t; step = true; say.push('The first sound went out through the Main of the 24R.'); }
    if (step) this.#save(); return say;
  }
  soon(t = this.t) { return !!this.service && this.service.start - t < 3 * 60 * MIN; }

  // How long a step that comes by itself may take: three times the usual, but at least two minutes and at most five.
  allowed(k) { const d = this.list.map((x) => x.steps?.[k] - x.steps?.[AFTER[k]]).filter((x) => x >= 0).sort((a, b) => a - b); return d.length >= 3 ? Math.min(5 * MIN, Math.max(2 * MIN, 3 * d[d.length >> 1])) : 3 * MIN; }
  // true = this is not a trouble yet, it is a step that is still to come
  waits(id, t = this.t) {
    if (!this.need.length) return false; const gone = /^offline-(c32|r24)$/.exec(id)?.[1]; if (gone && this.lost[gone] && t - this.lost[gone] < this.blink) return true;
    if (!this.phase) return this.before?.phase !== 'on' && (id === 'clock-c32' || !!stepOf(id)); if (this.phase !== 'starting') return false; if (id === 'clock-c32') return !this.on.r24 ? !this.near(t) : t - Math.max(this.from.r24, this.from.c32 || 0) < this.allowed('clock');
    const k = stepOf(id); if (!k) return false; const pre = AFTER[k]; return pre ? !this.on[pre] || t - this.from[pre] < this.allowed(k) : !this.near(t); // what only follows from a missing console is not said beside it
  }
  // Outside the services, when nobody plays, a thing that is off is only off. Without hours or without levels nothing is known, so everything is said as before.
  calm(id, t = this.t) { return this.phase === 'on' && this.services.length > 0 && !this.near(t) && this.played !== null && t - this.played >= this.still && id !== 'rate' && !!stepOf(id); }
  // Goes over the judgement of lib/sound.mjs: takes out what is only awaited and makes quiet what disturbs nobody.
  soften(s, t = this.t) {
    const wait = new Set(), quiet = new Set(), alerts = [];
    for (const a of s.alerts) { const k = a.id === 'clock-c32' ? 'c32' : stepOf(a.id); if ((!a.on || t - this.lost[k] < this.blink) && this.waits(a.id, t)) wait.add(k); else if (!a.on && this.calm(a.id, t)) { quiet.add(k); alerts.push({ ...a, level: 'info', hall: 'Nobody plays now and there is no service.' }); } else alerts.push(a); }
    const x = this.service; if (this.phase === 'rest' && s.resting && x && t >= x.start - this.early && t < x.start + 10 * MIN) alerts.push({ id: 'not-started', level: 'warn', sure: 'certain', title: `The service is at ${hm(x.start)}, and the system is off`, where: 'The whole system', why: 'I do not see a console, and SuperRack is not running.', evidence: `Service on ${new Date(x.start).toLocaleDateString('en-GB')} at ${hm(x.start)}`, steps: ['Switch on the consoles and SuperRack. The amplifiers go on last.', 'If there is no service today, press “It is normal”.'], simple: 'Tell the technician that the system is not on yet.' });
    const nodes = (set) => new Set([...set].flatMap((k) => NODE[k])), W = nodes(wait), Q = nodes(quiet), chain = s.chain.map((n) => (n.level === 'ok' ? n : W.has(n.id) ? { ...n, level: 'rest', detail: 'not ready yet' } : Q.has(n.id) ? { ...n, level: 'rest', detail: /*=word*/'off' } : n));
    return { ...s, alerts, chain, wait: [...wait], quiet: [...quiet] };
  }
  // The first sentence while the system is switched on, or null = the usual one.
  headline(s) {
    const heavy = s.alerts.filter((a) => a.verdict !== 'normal' && a.level !== 'info'), names = (L) => L.map((k) => NAME[k]).join(', ');
    if (this.phase === 'starting' && this.missing().length && !heavy.some((a) => a.level === 'crit')) return { level: 'info', headline: `Switching on. Waiting for: ${names(this.missing())}` }; if (heavy.length) return null;
    if (this.phase === 'rest' && s.resting) return this.soon() && this.service.start > this.t ? { level: 'rest', headline: `The system is off. The service is at ${hm(this.service.start)}` } : null;
    return s.quiet?.length ? { level: 'info', headline: `Not on: ${names(s.quiet)}. Nobody plays now` } : null;
  }
  // For the screen. null = there is nothing to show.
  view(t = this.t) {
    const s = this.service, ahead = !!s && s.start > t && this.soon(t), { phase, since, ready, hall, halted } = this;
    if (!phase || (phase === 'rest' && (!ahead || s.start - t <= this.early)) || (phase === 'on' && (!since || (t - Math.max(ready, this.last) > 20 * MIN && !(ahead && ready))))) return null;
    return { phase, since, ready, hall, halted, service: ahead || (s && t >= s.start) ? { start: s.start, on: t >= s.start } : null, steps: this.need.map((k) => ({ k, name: NAME[k], at: this.on[k] ? this.at[k] || null : null, on: !!this.on[k], self: !!AFTER[k], after: AFTER[k] ? NAME[AFTER[k]] : null, late: !this.on[k] && phase === 'starting' && (AFTER[k] ? !!this.on[AFTER[k]] && t - this.from[AFTER[k]] >= this.allowed(k) : this.near(t)) })) };
  }
  booting(id, t = Date.now()) { return this.phase === 'starting' && !!this.on[id] && t - this.from[id] < MIN; } // a console that has just been switched on sets its own gains one after another
}

// The clock of the console that is the master of the AVB network. Its state is read when we connect, and a console that was switched on before the 24R may say 0 for the whole day.
// Checked on 2027-01-02 in the recorded levels: on six days the state was 0 while the Main came through to the 24R, for more than four hours in all. So the sound decides, not the number.
// A number that turns to 0 before our eyes is believed until the sound is heard again. Crackling cannot be heard from here.
export class ClockProof {
  constructor() { this.clear(); }
  clear() { this.was = undefined; this.at = 0; this.live = false; }
  of(m, heard = 0, t = Date.now()) {
    if (!m) { this.clear(); return m; } if (this.was === undefined) { this.was = m.clock; this.at = t; } else if (m.clock !== this.was) { this.was = m.clock; this.at = t; this.live = true; }
    if (!m.clockOwn || m.clock === undefined || m.clock === 1) return m; return heard > this.at + 5000 ? { ...m, clock: 1 } : this.live ? m : { ...m, clockRead: true }; // clockRead: nothing is said of it. If the Main does not come through, main-lost says so.
  }
}
