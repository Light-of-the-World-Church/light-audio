// guide.mjs: the living guide. Rules in our own words are in library/guide.md; the program reads that file and shows a rule
// next to the problem it answers, with a link that opens the manual at the right page. The file is read again whenever it changes,
// so a rule can be added without a new version. Page numbers are the printed ones; `off` is what must be added for the page of the PDF.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createHash } from 'node:crypto';
export const BOOKS = {
  'пулт': { title: '32-ката: ръководство', file: 'OM_StudioLive-Series-III-Console-Mixers_EN.pdf', bg: 'OM_StudioLive-Series-III-Console-Mixers_BG.pdf', off: 4, group: 'Пултове' },
  '24R': { title: '24R: ръководство', file: 'OM_StudioLive-Series-III-Rack-Mixers_EN.pdf', bg: 'OM_StudioLive-Series-III-Rack-Mixers_BG.pdf', off: 2, group: 'Пултове' },
  Stagebox: { title: 'Stagebox и Monitor Mixer', file: 'SUP_StudioLive-Series-III-Stagebox-Mode_EN.pdf', off: 1, group: 'Пултове' },
  'схема': { title: 'Схема на сигнала в пулта', file: 'SUP_Series-III-Block-Diagram.pdf', off: 0, group: 'Пултове' },
  'схема 24R': { title: 'Схема на сигнала в 24R', file: 'OM_2779200202_StudioLive_24R_Block_Diagram_v11.pdf', off: 0, group: 'Пултове' },
  'лист 32S': { title: '32S: технически лист (по-новият модел)', file: 'TS_studiolive32s_EN.pdf', off: 0, group: 'Пултове' },
  'сравнение': { title: 'Сравнение на моделите', file: 'SUP_StudioLive-Series-III-Comaparison-Chart.pdf', off: 0, group: 'Пултове' },
  UC: { title: 'Universal Control', file: 'UM_Universal-Control-for-StudioLive-Mixers_EN.pdf', off: 3, group: 'Пултове' },
  'UC 4.7.2': { title: 'Universal Control 4.7.2 (нашият): какво е новото', file: 'Universal_Control_4.7.2_Release_Notes.pdf', group: 'Пултове' },
  'UC 4.7': { title: 'Universal Control 4.7: какво е новото', file: 'UniversalControl_4_7_ReleaseNotes_20250826.pdf', group: 'Пултове' },
  'UC 5.1': { title: 'Universal Control 5.1: какво е новото (не е при нас)', file: 'Fender_Universal_Control_v5_1_Milestone_Release_Notes.pdf', group: 'Пултове' },
  QMix: { title: 'QMix-UC (IEM от телефон)', file: 'UM_QMix-UC_EN.pdf', off: 2, group: 'Пултове' },
  AVB: { title: 'AVB: ръководство за свързване', file: 'SUP_Advanced-AVB-Integrator-Application-Guide_EN.pdf', off: 2, group: 'Мрежа и AVB' },
  'мрежа': { title: 'Мрежата за управление', file: 'SUP_Networking-for-StudioLive-Remote-Control_EN.pdf', off: 2, group: 'Мрежа и AVB' },
  'суич': { title: 'AVB мрежа и суичът SW5E: пълно ръководство', file: 'OM_2779300103_SW5E_StudioLive-Series-III-AVB-Networking-Guide_EN.pdf', off: 3, group: 'Мрежа и AVB' },
  SW5E: { title: 'Суичът SW5E: лампи и портове', file: 'OM_2779300103_SW5E_Quick-Start-Guide_Multi.pdf', off: 0, group: 'Мрежа и AVB' },
  'лист SW5E': { title: 'Суичът SW5E: технически лист', file: 'OM_277930X103_PreSonus-SW5E-Network-Switch-and-Bridge_Tech-Sheet_EN.pdf', off: 0, group: 'Мрежа и AVB' },
  USB: { title: 'Пултът като аудио интерфейс', file: 'OM_2779200404_Audio_Interface_Mode_and_WDM_Guide_for_StudioLive_Series_III_Mixers_EN.pdf', off: 2, group: 'Мак и запис' },
  'Studio One': { title: 'Studio One с пулта', file: 'UM_Fender-Studio-Pro-Integration-with-StudioLive-Mixers_EN.pdf', off: 2, group: 'Мак и запис' },
  Capture: { title: 'Capture (запис)', file: 'UM_Capture_EN.pdf', off: 2, group: 'Мак и запис' },
  SuperRack: { title: 'SuperRack Performer (V14, нашата версия)', file: 'Waves_SuperRack-Performer-User-Guide_V14.pdf', off: 0, group: 'Мак и запис' },
  'Studio One 5': { title: 'Studio One 5: пълното ръководство', web: 's1', group: 'Мак и запис' },
  Ableton: { title: 'Ableton Live 12 (и Lite): пълното ръководство', file: 'live12-manual-en.pdf', off: 0, group: 'Музиканти' },
  '24c': { title: 'Studio 24c', file: 'OM_2777700403_Studio_24c_EN.pdf', bg: 'OM_2777700403_Studio-24c_11112023_BG.pdf', off: 2, group: 'Малки интерфейси' },
  '26c': { title: 'Studio 26c', file: 'OM_2777700404_Studio-26c_EN.pdf', bg: 'OM_Studio-68c-26c_11112023_BG.pdf', off: 2, group: 'Малки интерфейси' },
  Logic: { title: 'Пултът управлява Logic', file: 'SUP_StudioLive-Series-III-Mackie-Control-Emulation-DAW-Control-Addendum_EN.pdf', off: 2, group: 'Мак и запис' },
  'Pro Tools': { title: 'Пултът управлява Pro Tools', file: 'SUP_StudioLive-Series-III-HUI-DAW-Control-Addendum_EN.pdf', off: 2, group: 'Мак и запис' },
  'кросоувър': { title: 'Кросоувърът dbx VENU360: пълното ръководство', file: 'DriveRack_VENU360_Manual_5058681-C.pdf', off: 2, group: 'Колони' },
  'кросоувър бързо': { title: 'Кросоувърът dbx VENU360: бърз старт', file: 'VENU360_Quick_Start_5041207-B.pdf', off: 0, group: 'Колони' },
  'PSE': { title: 'PSE: по-малко шум и микрофония', file: 'waves-plugins/pse.pdf', off: 1, group: 'Плъгини на Waves' },
  'Tune': { title: 'Waves Tune Real-Time', file: 'waves-plugins/Waves-Tune-Real-Time.pdf', off: 0, group: 'Плъгини на Waves' },
  'C6': { title: 'C6', file: 'waves-plugins/C6.pdf', off: 0, group: 'Плъгини на Waves' },
  'F6': { title: 'F6', file: 'waves-plugins/F6.pdf', off: 0, group: 'Плъгини на Waves' },
  'Silk Vocal': { title: 'Silk Vocal', file: 'waves-plugins/Silk-Vocal.pdf', off: 0, group: 'Плъгини на Waves' },
  'VEQ4': { title: 'VEQ4', file: 'waves-plugins/VEQ4.pdf', off: 0, group: 'Плъгини на Waves' },
  'CLA-76': { title: 'CLA-76', file: 'waves-plugins/CLA-76.pdf', off: 0, group: 'Плъгини на Waves' },
  'Vocal Rider': { title: 'Vocal Rider', file: 'waves-plugins/Vocal-Rider.pdf', off: 0, group: 'Плъгини на Waves' },
  'Smack Attack': { title: 'Smack Attack', file: 'waves-plugins/Smack-Attack.pdf', off: 0, group: 'Плъгини на Waves' },
  'SSL': { title: 'SSL G-Channel', file: 'waves-plugins/SSLChannel.pdf', off: 0, group: 'Плъгини на Waves' },
  'Bass Rider': { title: 'Bass Rider', file: 'waves-plugins/Bass-Rider.pdf', off: 0, group: 'Плъгини на Waves' },
  'BB Tubes': { title: 'Magma BB Tubes', file: 'waves-plugins/BB-Tubes.pdf', off: 0, group: 'Плъгини на Waves' },
  'Lil Tube': { title: 'Magma Lil Tube', file: 'waves-plugins/Lil-Tube.pdf', off: 0, group: 'Плъгини на Waves' },
  'OneKnob': { title: 'OneKnob', file: 'waves-plugins/OneKnob-Series.pdf', off: 0, group: 'Плъгини на Waves' },
  'H-Reverb': { title: 'H-Reverb', file: 'waves-plugins/H-Reverb.pdf', off: 0, group: 'Плъгини на Waves' },
  'H-Delay': { title: 'H-Delay', file: 'waves-plugins/H-Delay.pdf', off: 0, group: 'Плъгини на Waves' },
  'DeEsser': { title: 'DeEsser', file: 'waves-plugins/DeEsser.pdf', off: 0, group: 'Плъгини на Waves' },
  'Waves Harmony': { title: 'Waves Harmony', file: 'waves-plugins/Waves-Harmony.pdf', off: 0, group: 'Плъгини на Waves' },
  'Waves': { title: 'Waves: общо за всички плъгини', file: 'waves-plugins/Waves-System-Guide.pdf', off: 0, group: 'Плъгини на Waves' },
};
// The Studio One manual is not a PDF. It is the help that came with the program and stays where Studio One put it on this Mac.
export const WEB = { s1: process.env.AUDIOSYSTEM_S1HELP || path.join(os.homedir(), 'Library/Application Support/PreSonus/Studio One 5/Extensions/presonus.studioone5.en.help/help/en') };
export const HELP = { '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg' };
const SECTIONS = { Setup: 'Настройка', Recording: 'Запис', Editing: 'Редакция', Arranging: 'Подреждане', Mixing: 'Миксиране', Mastering: 'Мастеринг (Project)', Show: 'Show: на живо', 'Saving, Import and Export': 'Запазване, внос и износ', Automation: 'Автоматизация', 'Built-In_Effects': 'Ефекти', Fundamentals: 'Основни неща', Pages: 'Страниците', Getting_Started: 'Инсталиране', The_Browser: 'Браузърът', Control_Link: 'Управление с уреди', 'Built-In_Instruments': 'Инструменти', Score_Editor: 'Ноти', Video_Playback_and_Sync: 'Видео' };
const topicsOf = new Map(); // read once: the list of chapters does not change while the program runs
export function topics(web) {
  if (topicsOf.has(web)) return topicsOf.get(web); const root = path.join(WEB[web], 'Content'), out = [];
  try { for (const [dir, name] of Object.entries(SECTIONS)) { const d = [dir, `${dir}_Topics`].find((x) => fs.existsSync(path.join(root, x))); if (!d) continue; for (const f of fs.readdirSync(path.join(root, d)).filter((x) => x.endsWith('.htm')).sort((a, b) => b.startsWith('Chapter') - a.startsWith('Chapter') || a.localeCompare(b))) out.push({ id: f.slice(0, -4).replaceAll(' ', '_'), f: `Content/${d}/${f}`, t: (/<title>([^<]+)/.exec(fs.readFileSync(path.join(root, d, f), 'utf8'))?.[1] || f.slice(0, -4)).replace(/&#160;|&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(), g: name }); } } catch { return []; }
  if (out.length) topicsOf.set(web, out); return out;
}
// A file of that help, and nothing outside its folder. The pages come without their scripts; a link to the internet opens apart.
export function helpFile(web, rel) { if (!Object.hasOwn(WEB, web)) return null; const f = path.resolve(WEB[web], rel); return f.startsWith(WEB[web] + path.sep) && HELP[path.extname(f).toLowerCase()] ? f : null; }
export const helpPage = (html) => html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<a\b(?=[^>]*\bhref="https?:)/gi, '<a target="_blank" rel="noopener noreferrer"');
export const CARE = { 'безопасно': 'safe', 'внимателно': 'care', 'извън служба': 'off', 'само гледай': 'look' };
const plain = (s) => s.replace(/[*`]/g, '').trim();
const idOf = (s) => createHash('sha1').update(s).digest('hex').slice(0, 8); // the same while the title is the same, wherever the rule stands in the file

// "пулт 113, 24R 9, суич, Studio One 5 Mixing_Down" → [{ book, page }], or { book, topic } for the manual that has chapters instead of pages. A name may have spaces, the page is the last number.
export function pages(line) { return line.split(',').map((x) => x.trim()).filter(Boolean).map((x) => { if (BOOKS[x]) return { book: x }; const w = /^(.+) (\S+)$/.exec(x); if (w && BOOKS[w[1]]?.web) return { book: w[1], topic: w[2] }; const m = /^(.+?)\s+(\d+)$/.exec(x); return m && BOOKS[m[1]] ? { book: m[1], page: Number(m[2]) } : { bad: x }; }); }
export function parse(text) {
  const out = []; let group = '', e = null;
  for (const raw of text.split('\n')) {
    const l = raw.trimEnd(); let m; if (/^```/.test(l)) continue;
    if ((m = /^## (.+)/.exec(l))) { group = m[1].trim(); e = null; continue; }
    if ((m = /^### (.+)/.exec(l))) { e = { id: idOf(m[1].trim()), title: m[1].trim(), group, when: '', alerts: [], care: 'care', steps: [], why: '', pages: [], links: [] }; out.push(e); continue; }
    if (!e) continue;
    if ((m = /^\d+\.\s+(.+)/.exec(l))) { e.steps.push(plain(m[1])); continue; }
    if (!(m = /^\*\*(\S[^*]*):\*\*\s*(.*)/.exec(l))) continue; const v = m[2].trim();
    if (m[1] === 'Кога') e.when = plain(v); else if (m[1] === 'Сигнал') e.alerts = v.split(',').map((x) => x.trim()).filter(Boolean); else if (m[1] === 'Внимание') e.care = CARE[v] || 'care'; else if (m[1] === 'Защо') e.why = plain(v);
    else if (m[1] === 'Страница') e.pages = pages(v).filter((p) => p.book); else if (m[1] === 'Виж') e.links = [...v.matchAll(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g)].map((x) => ({ text: x[1], url: x[2] }));
  }
  return out;
}
export const matches = (pattern, id) => (pattern.endsWith('*') ? id.startsWith(pattern.slice(0, -1)) : pattern === id);
const stems = (s) => [...new Set((s.toLowerCase().match(/[\p{L}\d]+/gu) || []).filter((w) => w.length > 2 || /\d/.test(w)).map((w) => w.slice(0, 5)))];

// The first table under a heading, as rows of plain words.
export function table(text, heading) { const part = text.split(/^## /m).find((x) => x.startsWith(heading)); if (!part) return []; const plain = (x) => x.replace(/\*\*|`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim().replace(/^❓$/, 'не се знае').replace(/❓\s*/g, ''); return part.split('\n').filter((l) => /^\|/.test(l) && !/^\|[\s:|-]+\|$/.test(l)).map((l) => l.replace(/^\||\|\s*$/g, '').split('|').map(plain)); }

export class Guide {
  constructor(kb) { this.file = path.join(kb, 'library', 'guide.md'); this.dir = path.join(kb, 'manuals'); this.rules = []; this.stamp = -1; this.at = 0; }
  read(t = Date.now()) { // looks at the file at most every 2 s; a file that is being saved or missing leaves the old rules
    if (t - this.at < 2000 && this.stamp >= 0) return this.rules; this.at = t;
    try { const m = fs.statSync(this.file).mtimeMs; if (m !== this.stamp) { const r = parse(fs.readFileSync(this.file, 'utf8')); if (r.length) this.rules = r; this.stamp = m; } } catch {} return this.rules;
  }
  get key() { this.read(); return `${this.rules.length}-${Math.round(this.stamp)}`; }
  for(id) { return this.read().filter((r) => r.alerts.some((p) => matches(p, id))).map((r) => r.id); }
  // A word that stands in few rules says more than one that stands everywhere ("канал", "звук").
  search(q, n = 4) { const w = stems(q), R = this.read().map((r) => ({ id: r.id, g: r.group.toLowerCase(), t: r.title.toLowerCase(), k: r.when.toLowerCase(), b: `${r.steps.join(' ')} ${r.why}`.toLowerCase() })); if (!w.length) return []; const phrase = q.trim().toLowerCase();
    const rare = new Map(w.map((x) => [x, Math.log(1 + R.length / (1 + R.filter((r) => `${r.t} ${r.k}`.includes(x)).length))]));
    return R.map((r) => { let score = 0, found = 0; for (const x of w) { const a = r.t.includes(x), b = r.k.includes(x), c = r.b.includes(x), d = r.g.includes(x); if (a || b || c || d) found++; score += (a * 4 + b * 3 + c * 0.7 + d * 2) * rare.get(x); } if (phrase.length > 3 && r.k.includes(phrase)) score += 6; return { id: r.id, score: score * (found / w.length) }; }).filter((x) => x.score >= 2).sort((a, b) => b.score - a.score).slice(0, n).map((x) => x.id); }
  books() { return Object.entries(BOOKS).map(([id, b]) => ({ id, title: b.title, group: b.group, off: b.off || 0, ...(b.web ? { web: b.web, topics: topics(b.web), here: topics(b.web).length > 0 } : b.file ? { file: b.file, here: fs.existsSync(path.join(this.dir, b.file)), ...(b.bg && fs.existsSync(path.join(this.dir, b.bg)) && { bg: b.bg }) } : { url: b.url, at: b.at || null }) })); }
  versions() { try { const [, ...rows] = table(fs.readFileSync(path.join(this.dir, '../projects/updates-after-holidays.md'), 'utf8'), 'Списъкът'); return rows.map(([what, have, last, good, risk]) => ({ what, have, last, good, risk })); } catch { return []; } }
  // Only a manual from the list above can be asked for; a name never reaches the disk as a path.
  path(name) { return Object.values(BOOKS).some((b) => b.file === name || b.bg === name) ? path.join(this.dir, name) : null; }
}
