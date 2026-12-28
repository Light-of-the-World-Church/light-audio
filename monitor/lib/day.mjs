// day.mjs: „Денят на една линия“. One day told from what is already written: the diary of that day and the recorded level of the Main. Reads only the monitor's own files.
import fs from 'node:fs'; import path from 'node:path';
const DAY = /^\d{4}-\d\d-\d\d$/;
export const days = (dir) => { try { return fs.readdirSync(path.join(dir, 'diary')).filter((f) => DAY.test(f.slice(0, 10)) && f.endsWith('.md')).map((f) => f.slice(0, 10)).sort().reverse(); } catch { return []; } };
export function linesOf(dir, day) {
  if (!DAY.test(day || '')) return null; let text; try { text = fs.readFileSync(path.join(dir, 'diary', `${day}.md`), 'utf8'); } catch { return null; }
  return text.split('\n').map((l) => l.replace(/\0/g, '').match(/^- \*\*(\d\d:\d\d:\d\d)\*\* ([^:]+): (.*)$/)).filter(Boolean).map((m) => ({ t: +new Date(`${day}T${m[1]}`), kind: m[2], text: m[3] }));
}
// Spans have a beginning and an end, marks are one moment. A trouble that comes back within 2 minutes is the same trouble: a loose cable must not fill the line.
export function storyOf(lines, end = lines.at(-1)?.t || 0) {
  const spans = [], marks = [], open = new Map(), shut = (k, t) => { const s = open.get(k); if (s) { s.to = t; open.delete(k); } }, start = (k, s) => { const last = spans.findLast((x) => x.key === k); if (last && s.from - last.to < 120000) { last.to = null; last.times = (last.times || 1) + 1; open.set(k, last); } else { spans.push(s); open.set(k, s); } };
  for (const { t, kind, text } of lines) {
    if (kind === 'Спешно' || kind === 'Внимание') { const title = text.split('. ')[0]; if (/^Записът спря|изчезна, докато записваше/.test(text)) { shut('rec', t); marks.push({ t, kind: 'warn', text }); continue; } start(title, { key: title, kind: 'trouble', level: kind === 'Спешно' ? 'crit' : 'warn', from: t, to: null, title }); }
    else if (kind === 'Отмина' || kind === 'Не се вижда') { shut(text.replace(/\.$/, ''), t); if (/^Режим проповед/.test(text)) shut('sermon', t); }
    else if (kind === 'За знание' && /^Режим проповед/.test(text)) start('sermon', { key: 'sermon', kind: 'sermon', from: t, to: null, title: 'Режим проповед' });
    else if (kind === 'Запис' && /тръгна|^Записва се|записва \(/.test(text)) { if (!open.has('rec')) start('rec', { key: 'rec', kind: 'rec', from: t, to: null, title: 'Запис' }); } else if (kind === 'Запис' && /спря/.test(text)) shut('rec', t);
    else if (kind === 'Промяна' && /извикана е сцена|много промени/.test(text)) marks.push({ t, kind: 'scene', text }); else if (kind === 'SuperRack') marks.push({ t, kind: 'scene', text: `SuperRack: ${text}` });
    else if (kind === 'Запомнено') marks.push({ t, kind: 'good', text }); else if (kind === 'Коментар') marks.push({ t, kind: 'note', text }); else if (['Начало', 'Край', 'Нова версия', 'Наблюдение'].includes(kind)) { marks.push({ t, kind: 'self', text }); if (kind === 'Начало') for (const k of [...open.keys()]) shut(k, t); }
  }
  for (const s of spans) { s.to ??= end; delete s.key; } return { spans, marks };
}
// A long time without the consoles and without a sound is most probably a switched off system and not a trouble. It becomes one calm span, and what follows from it is not counted.
const FOLLOWS = /^(Нямам връзка с|Макът не вижда 32-ката по USB|(24R|32-ката) няма стабилен AVB часовник)/;
export function quietOff(story, main, least = 600000) {
  const gone = story.spans.filter((s) => s.kind === 'trouble' && /^Нямам връзка с/.test(s.title) && s.to - s.from >= least && !main.some((r) => r[0] > s.from + 60000 && r[0] < s.to - 60000 && r[1] !== null && r[1] > -60)).sort((a, b) => a.from - b.from), offs = [];
  for (const g of gone) { const last = offs.at(-1); if (last && g.from <= last.to + 60000) last.to = Math.max(last.to, g.to); else offs.push({ kind: 'off', from: g.from, to: g.to, title: 'Без връзка с пултовете, вероятно изключени' }); }
  const inside = (s) => s.kind === 'trouble' && FOLLOWS.test(s.title) && offs.some((o) => s.from >= o.from - 60000 && s.to <= o.to + 120000); return { ...story, spans: [...story.spans.filter((s) => !inside(s)), ...offs].sort((a, b) => a.from - b.from) };
}
export function dayOf(dir, day, box, { points = 480, now = Date.now() } = {}) {
  const lines = linesOf(dir, day); if (!lines) return null; const from = +new Date(`${day}T00:00:00`), to = Math.min(+new Date(`${day}T23:59:59`), now), want = ['r1', 'm1']; let L = { rows: [] }; try { if (box) L = box.read(from, to, want, 1440); } catch {}
  const k = L.rows.some((r) => typeof r[1] === 'number') ? 1 : 2, loud = L.rows.filter((r) => typeof r[k] === 'number' && r[k] > -60); // where something was heard
  const a = Math.min(loud[0]?.[0] ?? Infinity, lines[0]?.t ?? Infinity), b = Math.max(loud.at(-1)?.[0] ?? 0, lines.at(-1)?.t ?? 0), A = Number.isFinite(a) ? a : from, B = Math.min(now, Math.max(b, A + 600000));
  let main = L.rows.filter((r) => r[0] >= A && r[0] <= B).map((r) => [r[0], typeof r[k] === 'number' ? r[k] : null]); if (main.length > points) { const n = Math.ceil(main.length / points); main = main.reduce((o, r, i) => { const j = Math.floor(i / n); if (!o[j]) o[j] = [...r]; else if (r[1] !== null && !(o[j][1] >= r[1])) o[j][1] = r[1]; return o; }, []); }
  const story = quietOff(storyOf(lines, B), main), n = (f) => lines.filter(f).length; const busy = new Map(); for (const l of lines) if (l.kind === 'Промяна') { const m = Math.floor(l.t / 60000) * 60000; busy.set(m, (busy.get(m) || 0) + 1); }
  return { day, from: A, to: B, busy: [...busy], who: k === 1 ? 'Main на 24R' : 'Main на 32-ката', main, ...story, lines, sum: { trouble: story.spans.filter((s) => s.kind === 'trouble').length, changes: n((l) => l.kind === 'Промяна'), scenes: story.marks.filter((m) => m.kind === 'scene').length, rec: story.spans.filter((s) => s.kind === 'rec').reduce((m, s) => m + s.to - s.from, 0) } };
}
