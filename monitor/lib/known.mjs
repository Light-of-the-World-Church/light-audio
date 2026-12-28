// known.mjs: how every device looked when it was last seen, and which connections a person has said are right.
// It only compares what the monitor has already read and writes its own files. Nothing is sent to any device.
//   last    device -> the last model seen, so that the picture stays whole while something is off
//   normal  device -> scene, snapshot or song -> the connections that a person accepted
//   changes every difference found, with the answer: did we do it, and why. Claude reads changes.json when asked.
import fs from 'node:fs'; import path from 'node:path';
import { flatten, dropPrivate, consoleModel } from './state.mjs'; import { wiringOf, diffWiring, LABEL, placeOf, wiresOf, differ } from './wiring.mjs';
export { LABEL, placeOf, wiresOf, differ };
const BY = { r24: 'Друга сцена на 24R', c32: 'Друга сцена на 32-ката', sr: 'Друга снимка в SuperRack', song: 'Друга песен в Studio One' };

export class Known {
  constructor(file, dir) { this.file = file; this.dir = dir; for (const d of [path.dirname(file), dir]) fs.mkdirSync(d, { recursive: true }); this.last = this.#load(file, {}); this.normal = this.#load(path.join(dir, 'normal.json'), {}); this.changes = this.#load(path.join(dir, 'changes.json'), []); this.wait = {}; }
  #load(f, d) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } }
  #save(f, v) { fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(f + '.tmp', f); }
  save() { if (!this.fresh) return; this.fresh = false; this.#save(this.file, this.last); }
  #keep() { this.#save(path.join(this.dir, 'normal.json'), this.normal); this.#save(path.join(this.dir, 'changes.json'), this.changes.slice(-300)); }
  // Before a console was ever seen by this version: its newest saved snapshot. If the last connections written by the monitor are the same, that later time counts.
  seed(id, dir, wiring) {
    if (this.last[id]) return false; const want = id === 'r24' ? /^studiolive24r_.*\.json$/ : /^studiolive32_.*\.json$/; let files = [];
    try { files = fs.readdirSync(dir).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).flatMap((d) => fs.readdirSync(path.join(dir, d)).filter((f) => want.test(f)).map((f) => path.join(dir, d, f))).sort(); } catch {}
    try { const f = files.at(-1), m = consoleModel(dropPrivate(flatten(JSON.parse(fs.readFileSync(f, 'utf8')).state.internal)), id); if (!m) return false; const [, d, h, i, s] = /_(\d{4}-\d\d-\d\d)_(\d\d)(\d\d)(\d\d)\.json$/.exec(f); let at = Date.parse(`${d}T${h}:${i}:${s}Z`); // snapshot names are in UTC
      const mine = wiringOf({ [id]: m }), same = wiring && Object.keys(mine).every((k) => wiring.map[k] === mine[k]); if (same) at = Math.max(at, Date.parse(wiring.at)); this.last[id] = { at, model: m }; this.fresh = true; this.normal[id] ??= { [placeOf(id, m)]: { at, by: 'запазената снимка', why: '', wires: wiresOf(id, m) } }; this.#keep(); return true; } catch { return false; }
  }
  see(id, model, t) { this.last[id] = { at: +t, model }; this.fresh = true; }
  all(now) { const o = {}; for (const id of Object.keys(LABEL)) o[id] = now[id] && !now[id].error ? now[id] : this.last[id]?.model || now[id] || null; return o; }
  open(id) { return this.changes.findLast((c) => c.dev === id && !c.gone && !c.answer?.mine) || null; }
  waiting() { return this.changes.filter((c) => !c.gone && !c.answer?.mine); }
  // Compare a device that is seen now with what is normal for its scene. Returns lines for the diary. A state counts only after it has stayed the same for `settle` ms.
  check(id, model, t, { settle = 0 } = {}) {
    const place = placeOf(id, model), wires = wiresOf(id, model), key = JSON.stringify([place, wires]); if (this.wait[id]?.done === key) return []; if (this.wait[id]?.key !== key) this.wait[id] = { key, since: +t }; if (+t - this.wait[id].since < settle) return []; this.wait[id].done = key;
    const N = (this.normal[id] ??= {}), at = +t, out = [], known = N[place], usual = known ? place : Object.keys(N).sort((a, b) => N[b].at - N[a].at)[0];
    if (usual === undefined) { N[place] = { at, by: 'програмата', why: 'първото, което видях', wires }; this.#keep(); return [`${LABEL[id]}: приех сегашните връзки за обичайни. Ако нещо не е вярно, кажи.`]; }
    const list = differ(id, N[usual].wires, wires, model), old = this.open(id);
    if (!list.length) { if (old) { old.gone = at; out.push(`${LABEL[id]}: върна се както беше обичайно.`); } if (!known) { N[place] = { at, by: 'програмата', why: `същите връзки като „${usual}“`, wires }; out.push(`${BY[id]}: „${place}“. Връзките са същите.`); } if (out.length) this.#keep(); return out; }
    const same = (c) => c.dev === id && c.place === place && JSON.stringify(c.list.map((x) => [x.key, x.to])) === JSON.stringify(list.map((x) => [x.key, x.to])); if (old && same(old)) return [];
    const again = this.changes.findLast((c) => c.gone && !c.answer && same(c)); if (old && old !== again) { if (!old.answer && old.place === place) { Object.assign(old, { list, rev: old.rev + 1, seen: at }); this.#keep(); return [this.#line(old)]; } old.gone = at; }
    if (again) Object.assign(again, { gone: null, seen: at, rev: again.rev + 1, times: (again.times || 1) + 1 }); else this.changes.push({ id: `${id}-${at}`, dev: id, place, usual: known ? null : usual, at, seen: at, rev: 1, list, answer: null, gone: null }); this.#keep(); return [this.#line(again || this.changes.at(-1))];
  }
  #line(c) { return `${c.usual === null ? LABEL[c.dev] : `${BY[c.dev]}: „${c.place}“`}: ${c.list.length === 1 ? 'една връзка е различна' : `${c.list.length} връзки са различни`} от обичайното. ${c.list.slice(0, 6).map((x) => `${x.what}: ${x.from} → ${x.to}`).join('; ')}${c.list.length > 6 ? `; и още ${c.list.length - 6}` : ''}. Чака отговор.`; }
  // The answer. "We did it" makes these connections normal for this scene. Refused when something moved after the question was drawn.
  answer(id, rev, mine, why, by, t = new Date()) {
    const c = this.changes.find((x) => x.id === id); if (!c || c.answer?.mine) return { error: 'Този въпрос вече е приключен.' }; if (c.gone) return { error: 'Връзките вече са върнати както бяха.' }; if (c.rev !== rev) return { error: 'Междувременно се смени още нещо. Виж пак списъка.' };
    const m = this.last[c.dev]?.model; if (!m || placeOf(c.dev, m) !== c.place) return { error: 'Сега е заредена друга сцена.' }; const wires = wiresOf(c.dev, m); if (c.list.some((x) => (wires[x.key] ?? 'няма') !== x.to)) return { error: 'Междувременно се смени още нещо. Виж пак след малко.' };
    c.answer = { mine: !!mine, why: String(why || '').trim().slice(0, 1000), by: String(by).slice(0, 40), at: +t }; if (mine) { this.normal[c.dev][c.place] = { at: +t, by: c.answer.by, why: c.answer.why, wires }; delete this.wait[c.dev]; } this.#keep();
    return { ok: true, line: `${LABEL[c.dev]}, ${c.list.length === 1 ? c.list[0].what : `${c.list.length} различни връзки`}: ${mine ? 'ние го направихме, вече е обичайно' : 'не сме ние'}${c.answer.why ? ` (${c.answer.why})` : ''}` };
  }
}
