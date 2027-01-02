// day.mjs: “The day on one line”. One day told from what is already written: the diary of that day and the recorded level of the Main. Reads only the monitor's own files.
import fs from 'node:fs'; import path from 'node:path';
const DAY = /^\d{4}-\d\d-\d\d$/, MIN = 60000;
export const days = (dir) => { try { return fs.readdirSync(path.join(dir, 'diary')).filter((f) => DAY.test(f.slice(0, 10)) && f.endsWith('.md')).map((f) => f.slice(0, 10)).sort().reverse(); } catch { return []; } };
export function linesOf(dir, day) {
  if (!DAY.test(day || '')) return null; let text; try { text = fs.readFileSync(path.join(dir, 'diary', `${day}.md`), 'utf8'); } catch { return null; }
  return text.split('\n').map((l) => l.replace(/\0/g, '').match(/^- \*\*(\d\d:\d\d:\d\d)\*\* ([^:]+): (.*)$/)).filter(Boolean).map((m) => ({ t: +new Date(`${day}T${m[1]}`), kind: m[2], text: m[3] }));
}
// The title of a trouble ends at the first ". " that is not inside “a name”. When it ends, the diary may already call it by another number or name, so without an exact match the shape decides.
export const titleOf = (text) => { let deep = 0; for (let i = 0; i < text.length; i++) { const c = text[i]; if (c === '“') deep++; else if (c === '”' && deep) deep--; else if (c === '.' && !deep && (text[i + 1] === ' ' || i === text.length - 1)) return text.slice(0, i); } return text; };
const shape = (s) => s.replace(/“[^”]*”/g, '“”').replace(/\d+/g, '#').replace(/: .*$/, ':');
const STOPPED = (l) => l.kind === 'End' || l.kind === 'New version' || (l.kind === 'Watching' && /^Stopped/.test(l.text)), STARTED = (l) => l.kind === 'Start' || (l.kind === 'Watching' && /^Started/.test(l.text));
// What one line of the diary opens or closes: [open?, key, title, kind of span, level].
function turn({ kind, text }) {
  if (kind === 'Urgent' || kind === 'Attention') return /^The recording stopped|disappeared while recording/.test(text) ? [0, 'rec'] : [1, titleOf(text), titleOf(text), 'trouble', kind === 'Urgent' ? 'crit' : 'warn'];
  if (kind === 'Over' || kind === 'Not visible') return [0, /^Sermon mode/.test(text) ? 'sermon' : titleOf(text)]; if (kind === 'Good to know' && /^Sermon mode/.test(text)) return [1, 'sermon', 'Sermon mode', 'sermon'];
  if (kind === 'Recording' && !/^(No recording today|The reminder)/.test(text)) { if (/started|^Recording|is recording \(/.test(text)) return [1, 'rec', 'Recording', 'rec']; if (/stopped/.test(text)) return [0, 'rec']; } return null;
}
// Spans have a beginning and an end, marks are one moment. A trouble that comes back within 2 minutes is the same trouble: a loose cable must not fill the line. “flicks” says how often it did.
// While the program is stopped nothing is known, so nothing is counted; what was open goes on after the start only if the diary closes it later. “left” = what was open at the end of the day before.
export function storyOf(lines, end = lines.at(-1)?.t || 0, left = null) {
  const spans = [], marks = [], open = new Map(); let held = left?.held || [];
  const start = (k, s, again) => { const o = open.get(k); if (o) { if (!again) o.n++; if (s.level === 'crit') o.s.level = 'crit'; return; } const last = spans.findLast((x) => x.key === k); if (last && s.from - last.to < 2 * MIN) { last.to = null; if (!again) last.flicks = (last.flicks || 0) + 1; if (s.level === 'crit') last.level = 'crit'; open.set(k, { s: last, n: 1 }); } else { spans.push(s); open.set(k, { s, n: 1 }); } };
  const find = (k, map) => (map.has(k) ? k : [...map.keys()].filter((x) => shape(x) === shape(k)).at(-1)), shut = (k, t, all) => { const f = find(k, open), o = f !== undefined && open.get(f); if (!o || (!all && --o.n > 0)) return; o.s.to = t; open.delete(f); };
  const later = (k, i) => { for (const l of lines.slice(i + 1)) { const x = turn(l); if (!x || shape(x[1]) !== shape(k)) continue; return !x[0]; } return false; }; // is it closed later, before it is opened again
  for (const s of left?.open || []) start(s.key, { ...s, to: null }, true);
  lines.forEach((l, i) => {
    const { t, kind, text } = l, x = turn(l);
    if (STOPPED(l) || (kind === 'Start' && open.size)) { const at = kind === 'Start' ? Math.max(lines[i - 1]?.t ?? t, 0) : t; held = [...held, ...[...open].map(([key, o]) => ({ ...o.s, key }))]; for (const k of [...open.keys()]) shut(k, at, true); }
    if (STARTED(l)) { for (const s of held) if (later(s.key, i)) start(s.key, { ...s, from: t, to: null, flicks: undefined }, true); held = []; }
    if (x) { if (!x[0]) { shut(x[1], t, x[1] === 'rec' || x[1] === 'sermon'); if (x[1] === 'rec' && kind !== 'Recording') marks.push({ t, kind: 'warn', text }); } else if (!(x[1] === 'rec' && open.has('rec'))) start(x[1], { key: x[1], kind: x[3], ...(x[4] && { level: x[4] }), from: t, to: null, title: x[2] }, spans.some((s) => s.key === x[1] && t - s.to < 2 * MIN && lines.some((q) => STARTED(q) && q.t >= s.to && q.t <= t))); return; }
    if (kind === 'Change' && /was loaded|many changes/.test(text)) marks.push({ t, kind: 'scene', text }); else if (kind === 'SuperRack') marks.push({ t, kind: 'scene', text: `SuperRack: ${text}` });
    else if (kind === 'Remembered') marks.push({ t, kind: 'good', text }); else if (kind === 'Comment') marks.push({ t, kind: 'note', text }); else if (['Start', 'End', 'New version', 'Watching', 'Switching on'].includes(kind)) marks.push({ t, kind: 'self', text });
  });
  const rest = { open: [...open].map(([key, o]) => ({ ...o.s, key })), held }; for (const s of spans) { s.to ??= end; if (!s.flicks) delete s.flicks; delete s.key; } return { spans, marks, left: rest };
}
// What was still open when the day before ended. Three days back are enough: after that the program was certainly started again.
function leftFrom(dir, day, deep = 3) { if (!deep) return null; const y = new Date(`${day}T12:00:00`); y.setDate(y.getDate() - 1); const d = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`, lines = linesOf(dir, d); return lines ? storyOf(lines, +new Date(`${d}T23:59:59`), leftFrom(dir, d, deep - 1)).left : null; }

const OFFLINE = /^No connection to/, FOLLOWS = /^(No connection to|The Mac does not see the SL32 over USB|(24R|SL32) has no stable AVB clock)/, heard = (r) => r.slice(1).some((v) => typeof v === 'number' && v > -60);
// Hours without a single line and without a level: the Mac slept, or nothing was on. Nobody can say that a trouble or a recording went on through them.
export function cutBlind(story, times, end, least = 10 * MIN) {
  const T = [...new Set(times)].sort((a, b) => a - b), gaps = T.map((t, i) => [t, T[i + 1] ?? end]).filter(([a, b]) => b - a >= least); if (!T.length || !gaps.length) return story;
  return { ...story, spans: story.spans.flatMap((s) => { if (OFFLINE.test(s.title)) return [s]; let parts = [s]; for (const [a, b] of gaps) parts = parts.flatMap((p) => (p.to <= a || p.from >= b ? [p] : [...(p.from <= a ? [{ ...p, to: Math.max(a, p.from) }] : []), ...(p.to > b ? [{ ...p, from: b }] : [])])); return parts; }) };
}
// A long time without the consoles and without a sound is most probably a switched off system and not a trouble. It becomes one calm span, and what follows from it is not counted.
// But if either console still played, or it was loud when the link went and came back within the hour, it was a real loss and it stays.
export function quietOff(story, main, least = 10 * MIN) {
  const played = (s) => main.some((r) => r[0] > s.from + MIN && r[0] < s.to - MIN && heard(r)) || (s.to - s.from < 60 * MIN && main.some((r) => r[0] >= s.from - 2 * MIN && r[0] <= s.from && r.slice(1).some((v) => typeof v === 'number' && v > -45)));
  const gone = story.spans.filter((s) => s.kind === 'trouble' && OFFLINE.test(s.title) && s.to - s.from >= least && !played(s)).sort((a, b) => a.from - b.from), offs = [];
  for (const g of gone) { const last = offs.at(-1); if (last && g.from <= last.to + MIN) last.to = Math.max(last.to, g.to); else offs.push({ kind: 'off', from: g.from, to: g.to, title: 'No connection to the consoles, they are probably off' }); }
  const inside = (s) => s.kind === 'trouble' && FOLLOWS.test(s.title) && offs.some((o) => s.from >= o.from - MIN && s.to <= o.to + 2 * MIN); return { ...story, spans: [...story.spans.filter((s) => !inside(s)), ...offs].sort((a, b) => a.from - b.from) };
}
export function dayOf(dir, day, box, { points = 480, now = Date.now() } = {}) {
  const lines = linesOf(dir, day); if (!lines) return null; const from = +new Date(`${day}T00:00:00`), to = Math.min(+new Date(`${day}T23:59:59`), now); let L = { rows: [] }; try { if (box) L = box.read(from, to, ['r1', 'm1'], 1440); } catch {}
  const known = L.rows.filter((r) => r.slice(1).some((v) => v === null || typeof v === 'number')), one = (r) => (typeof r[1] === 'number' ? r[1] : typeof r[2] === 'number' ? r[2] : null), loud = known.filter(heard); // where something was heard, on either console
  let story = storyOf(lines, to, leftFrom(dir, day)); for (const s of story.spans) s.from = Math.max(from, s.from); if (known.length) story = cutBlind(story, [...known.map((r) => r[0]), ...lines.map((l) => l.t)], to); story = quietOff(story, known);
  // “Sermon mode” is known by the muted groups, and at night they are muted too: only the part where somebody really speaks counts.
  if (known.length) story.spans = story.spans.flatMap((s) => { if (s.kind !== 'sermon') return [s]; const all = known.filter((r) => r[0] >= s.from && r[0] <= s.to), on = all.filter((r) => r.slice(1).some((v) => typeof v === 'number' && v > -45)), x = on[0]?.[0], y = on.at(-1)?.[0]; return on.length >= 3 && on.length >= 0.4 * all.filter((r) => r[0] >= x && r[0] <= y).length ? [{ ...s, from: x, to: y }] : []; });
  const recs = story.spans.filter((s) => s.kind === 'rec'), a = Math.min(loud[0]?.[0] ?? Infinity, lines[0]?.t ?? Infinity, ...recs.map((s) => s.from)), b = Math.max(loud.at(-1)?.[0] ?? 0, lines.at(-1)?.t ?? 0, ...recs.map((s) => s.to)), A = Number.isFinite(a) ? a : from, B = Math.min(now, Math.max(b, A + 10 * MIN));
  story.spans = story.spans.filter((s) => s.to >= A && s.from <= B).map((s) => ({ ...s, from: Math.max(A, s.from), to: Math.min(B, s.to) }));
  let main = known.filter((r) => r[0] >= A && r[0] <= B).map((r) => [r[0], one(r)]); const T = [A, ...main.map((r) => r[0]), B], holes = main.length ? T.slice(1).map((t, i) => [T[i], t]).filter(([x, y]) => y - x > 3 * MIN) : [[A, B]]; // where no level was recorded: that is unknown, not quiet
  if (main.length > points) { const n = Math.ceil(main.length / points); main = main.reduce((o, r, i) => { const j = Math.floor(i / n); if (!o[j]) o[j] = [...r]; else if (r[1] !== null && !(o[j][1] >= r[1])) o[j][1] = r[1]; return o; }, []); }
  const n = (f) => lines.filter(f).length, busy = new Map(); for (const l of lines) if (l.kind === 'Change') { const m = Math.floor(l.t / MIN) * MIN; busy.set(m, (busy.get(m) || 0) + 1); }
  return { day, from: A, to: B, busy: [...busy], who: known.some((r) => typeof r[1] === 'number') ? 'Main on the 24R' : 'Main on the SL32', main, holes, spans: story.spans, marks: story.marks, lines, sum: { trouble: story.spans.filter((s) => s.kind === 'trouble').length, changes: n((l) => l.kind === 'Change'), scenes: story.marks.filter((m) => m.kind === 'scene').length, rec: recs.reduce((m, s) => m + s.to - s.from, 0) } };
}
