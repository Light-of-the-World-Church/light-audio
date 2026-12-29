// memory.mjs: the monitor's own memory: diary, questions, what is usual, what people said about an alert.
// Writes only inside its own data folder. Claude reads the diary and the questions from there.
import { attempt, saveJson, retry } from './disk.mjs';
import fs from 'node:fs';
import path from 'node:path';

const pad = (n) => String(n).padStart(2, '0');
export const dayOf = (t = new Date()) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
export const clockOf = (t = new Date()) => `${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
const DAYS_TO_KNOW = 3; // a value is "usual" after it was the same on this many different days

export class Memory {
  constructor(dir) {
    this.dir = dir; fs.mkdirSync(path.join(dir, 'diary'), { recursive: true });
    this.questions = this.#load('questions.json', []); this.feedback = this.#load('feedback.json', {}); this.learned = this.#load('learned.json', { days: [], values: {} }); this.issues = this.#load('issues.json', {});
    this.pending = []; this.recent = []; this.timer = setInterval(() => this.flush(), 5000); this.timer.unref();
  }
  #load(f, d) { try { return JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8')); } catch { return d; } }
  #save(f, v) { return saveJson(path.join(this.dir, f), v); }

  // --- diary
  note(kind, text, t = new Date()) {
    text = String(text).replace(/\0/g, ''); // names in the console are padded with zero bytes
    this.pending.push({ day: dayOf(t), line: `- **${clockOf(t)}** ${kind}: ${text}` });
    this.recent.unshift({ t: +t, kind, text }); this.recent.length = Math.min(this.recent.length, 200);
  }
  // After a stop or a restart the diary goes on from where it was: the last lines come back from the files, newest first.
  restore(max = 200, days = 14) {
    const D = path.join(this.dir, 'diary'), old = [];
    for (const f of fs.readdirSync(D).filter((x) => /^\d{4}-\d\d-\d\d\.md$/.test(x)).sort().slice(-days).reverse()) {
      const lines = fs.readFileSync(path.join(D, f), 'utf8').split('\n').map((l) => l.replace(/\0/g, '').match(/^- \*\*(\d\d:\d\d:\d\d)\*\* ([^:]+): (.*)$/)).filter(Boolean);
      old.push(...lines.map((m) => ({ t: +new Date(`${f.slice(0, 10)}T${m[1]}`), kind: m[2], text: m[3] })).reverse()); if (old.length >= max) break;
    }
    this.recent = [...this.recent, ...old].slice(0, max); return old.length;
  }
  // Problems that were open when the program stopped are not written again as new ones.
  openBefore() { return new Map(this.#load('open.json', []).map((a) => [a.id, a])); }
  loadTaps() { return this.#load('taps.json', []); } saveTaps(v) { this.#save('taps.json', v); } // what was tapped beside what the click was
  keepOpen(open) { const v = [...open.values()].map(({ id, title, evidence }) => ({ id, title, evidence })); const key = JSON.stringify(v); if (key === this.openKey) return; this.openKey = key; this.#save('open.json', v); }
  flush() {
    retry(); const by = {}; for (const p of this.pending.splice(0)) (by[p.day] ??= []).push(p.line);
    for (const [day, lines] of Object.entries(by)) if (!attempt('diary', () => {
      const f = path.join(this.dir, 'diary', `${day}.md`); fs.mkdirSync(path.dirname(f), { recursive: true });
      if (!fs.existsSync(f)) fs.writeFileSync(f, `# Diary of Svetlina Audio, ${day}\n\nWritten by the program. Claude reads it to think about it. The program changed nothing in the system.\n\n`);
      fs.appendFileSync(f, lines.join('\n') + '\n');
    })) this.pending = [...lines.map((line) => ({ day, line })), ...this.pending].slice(-20000); // nothing is lost: it is written when the disk takes it again
  }

  // --- questions: for a person, or for Claude to look up
  ask(id, text, { why = '', to = 'a person' } = {}, t = new Date()) {
    if (this.questions.some((q) => q.id === id)) return;
    this.questions.push({ id, text, why, to, asked: t.toISOString(), answer: null }); this.#save('questions.json', this.questions); this.note('Question', text, t);
  }
  answer(id, text) {
    const q = this.questions.find((x) => x.id === id); if (!q) return false;
    q.answer = String(text).slice(0, 2000); q.answered = new Date().toISOString(); this.#save('questions.json', this.questions); this.note('Answer', `${q.text} → ${q.answer}`); return true;
  }

  // --- verdicts on alerts. "normal" holds only while the evidence stays the same.
  judge(alert, verdict, note = '') {
    this.feedback[alert.id] = { verdict, note: String(note).slice(0, 1000), evidence: alert.evidence, at: new Date().toISOString() };
    this.#save('feedback.json', this.feedback); this.note('Verdict', `“${alert.title}” → ${verdict === 'normal' ? 'it is normal' : 'it is a problem'}${note ? ` (${note})` : ''}`);
  }
  verdictFor(alert) { const f = this.feedback[alert.id]; return f && f.evidence === alert.evidence ? f.verdict : null; }

  // --- every problem the program has found, with what people and Claude say about it. Claude reads issues.json when the user asks.
  seen(a, t = new Date()) { const i = (this.issues[a.id] ??= { id: a.id, first: t.toISOString(), times: 0, comments: [], solved: null }); i.title = a.title; i.where = a.where; i.level = a.level; i.evidence = a.evidence; i.last = t.toISOString(); i.times++; if (i.solved) { i.solved = null; this.note('Problem', `Again: ${a.title}`, t); } this.#save('issues.json', this.issues); }
  comment(id, text, by, t = new Date()) { const i = this.issues[id]; text = String(text || '').trim().slice(0, 2000); if (!i || !text) return false; i.comments.push({ at: t.toISOString(), by: String(by).slice(0, 40), text, about: i.title, evidence: i.evidence }); this.#save('issues.json', this.issues); this.note('Comment', `${by} about “${i.title}”: ${text}`, t); return true; }
  solve(id, by, t = new Date()) { const i = this.issues[id]; if (!i) return false; i.solved = i.solved ? null : { at: t.toISOString(), by }; this.#save('issues.json', this.issues); this.note('Problem', `“${i.title}” ${i.solved ? 'is marked as solved' : 'is open again'} (${by})`, t); return true; }

  // --- learning what is usual
  learn(facts, day = dayOf()) {
    if (!this.learned.days.includes(day)) this.learned.days.push(day);
    for (const f of facts) { const v = (this.learned.values[f.key] ??= {}); const days = (v[f.now] ??= []); if (!days.includes(day)) days.push(day); }
    this.#save('learned.json', this.learned);
  }
  unusual(facts, day = dayOf()) {
    const out = [];
    for (const f of facts) {
      const v = this.learned.values[f.key]; if (!v) continue;
      const past = (value) => (v[value] || []).filter((d) => d !== day).length;
      if (past(f.now)) continue;
      const best = Object.keys(v).filter((x) => x !== String(f.now)).map((x) => [x, past(x)]).sort((a, b) => b[1] - a[1]);
      if (best.length && best[0][1] >= DAYS_TO_KNOW && best.slice(1).every((x) => x[1] === 0)) out.push({ ...f, usual: best[0][0], days: best[0][1] });
    }
    return out;
  }
  progress() { return { days: this.learned.days.length, need: DAYS_TO_KNOW, facts: Object.keys(this.learned.values).length }; }
  close() { clearInterval(this.timer); this.flush(); }
}

// Facts that should normally stay the same from service to service.
export function factsOf(m, label) {
  if (!m) return [];
  const f = []; const add = (key, what, now, where = label) => f.push({ key: `${m.id}:${key}`, label: what, now: String(now), where });
  add('project', /*=word*/'project', m.project);
  for (const c of m.channels) { const n = `channel ${c.n}${c.name ? ` “${c.name}”` : ''}`; add(`ch${c.n}:in`, `input of ${n}`, `${c.src} ${c[c.src]}`); add(`ch${c.n}:48v`, `48V of ${n}`, c.phantom ? 'on' : 'off'); add(`ch${c.n}:name`, `name of channel ${c.n}`, c.name || 'no name'); }
  for (const g of [...m.aux, ...m.sub, ...m.fxbus]) if (g.name) add(`${g.path}:mute`, `mute of “${g.name}”`, g.mute ? 'on' : 'off');
  for (const [k, v] of Object.entries(m.avbSend)) if (k <= 24) add(`avb${k}`, `AVB send ${k}`, v ? `channel ${v}` : 'empty');
  return f;
}

// What appeared and what went away since the last look. "carried" = open before a restart and not checked yet: it waits until both consoles, the Mac and SuperRack are seen.
export function settle(active, open, carried, ready) {
  const fresh = [], gone = [], next = new Map(active);
  for (const [id, a] of active) { if (!open.has(id)) fresh.push(a); carried.delete(id); }
  for (const [id, a] of open) if (!active.has(id)) { if (carried.has(id) && !ready) next.set(id, a); else { carried.delete(id); gone.push(a); } }
  return { fresh, gone, open: next };
}
