// guide.mjs: the living guide. Rules in our own words are in library/guide.md; the program reads that file and shows a rule
// next to the problem it answers, with a link that opens the manual at the right page. The file is read again whenever it changes,
// so a rule can be added without a new version. Page numbers are the printed ones; `off` is what must be added for the page of the PDF.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createHash } from 'node:crypto';
export const BOOKS = {
  'console': { title: 'SL32: owner\'s manual', file: 'OM_StudioLive-Series-III-Console-Mixers_EN.pdf', bg: 'OM_StudioLive-Series-III-Console-Mixers_BG.pdf', off: 4, group: 'Consoles' },
  '24R': { title: '24R: owner\'s manual', file: 'OM_StudioLive-Series-III-Rack-Mixers_EN.pdf', bg: 'OM_StudioLive-Series-III-Rack-Mixers_BG.pdf', off: 2, group: 'Consoles' },
  Stagebox: { title: 'Stagebox and Monitor Mixer', file: 'SUP_StudioLive-Series-III-Stagebox-Mode_EN.pdf', off: 1, group: 'Consoles' },
  'diagram': { title: 'Signal flow inside the console', file: 'SUP_Series-III-Block-Diagram.pdf', off: 0, group: 'Consoles' },
  'diagram 24R': { title: 'Signal flow inside the 24R', file: 'OM_2779200202_StudioLive_24R_Block_Diagram_v11.pdf', off: 0, group: 'Consoles' },
  'sheet 32S': { title: '32S: technical sheet (the newer model)', file: 'TS_studiolive32s_EN.pdf', off: 0, group: 'Consoles' },
  'comparison': { title: 'The models compared', file: 'SUP_StudioLive-Series-III-Comaparison-Chart.pdf', off: 0, group: 'Consoles' },
  UC: { title: 'Universal Control', file: 'UM_Universal-Control-for-StudioLive-Mixers_EN.pdf', off: 3, group: 'Consoles' },
  'UC 4.7.2': { title: 'Universal Control 4.7.2 (ours): what is new', file: 'Universal_Control_4.7.2_Release_Notes.pdf', group: 'Consoles' },
  'UC 4.7': { title: 'Universal Control 4.7: what is new', file: 'UniversalControl_4_7_ReleaseNotes_20250826.pdf', group: 'Consoles' },
  'UC 5.1': { title: 'Universal Control 5.1: what is new (not in use here)', file: 'Fender_Universal_Control_v5_1_Milestone_Release_Notes.pdf', group: 'Consoles' },
  QMix: { title: 'QMix-UC (IEM from a phone)', file: 'UM_QMix-UC_EN.pdf', off: 2, group: 'Consoles' },
  AVB: { title: 'AVB: how to connect', file: 'SUP_Advanced-AVB-Integrator-Application-Guide_EN.pdf', off: 2, group: 'Network and AVB' },
  'network': { title: 'The control network', file: 'SUP_Networking-for-StudioLive-Remote-Control_EN.pdf', off: 2, group: 'Network and AVB' },
  'switch': { title: 'AVB networks and the SW5E switch: full manual', file: 'OM_2779300103_SW5E_StudioLive-Series-III-AVB-Networking-Guide_EN.pdf', off: 3, group: 'Network and AVB' },
  SW5E: { title: 'The SW5E switch: lamps and ports', file: 'OM_2779300103_SW5E_Quick-Start-Guide_Multi.pdf', off: 0, group: 'Network and AVB' },
  'sheet SW5E': { title: 'The SW5E switch: technical sheet', file: 'OM_277930X103_PreSonus-SW5E-Network-Switch-and-Bridge_Tech-Sheet_EN.pdf', off: 0, group: 'Network and AVB' },
  USB: { title: 'The console as an audio interface', file: 'OM_2779200404_Audio_Interface_Mode_and_WDM_Guide_for_StudioLive_Series_III_Mixers_EN.pdf', off: 2, group: 'Mac and recording' },
  'Studio One': { title: 'Studio One with the console', file: 'UM_Fender-Studio-Pro-Integration-with-StudioLive-Mixers_EN.pdf', off: 2, group: 'Mac and recording' },
  Capture: { title: 'Capture (recording)', file: 'UM_Capture_EN.pdf', off: 2, group: 'Mac and recording' },
  SuperRack: { title: 'SuperRack Performer (V14, our version)', file: 'Waves_SuperRack-Performer-User-Guide_V14.pdf', off: 0, group: 'Mac and recording' },
  'Studio One 5': { title: 'Studio One 5: the full manual', web: 's1', group: 'Mac and recording' },
  Ableton: { title: 'Ableton Live 12 (and Lite): the full manual', file: 'live12-manual-en.pdf', off: 0, group: 'Musicians' },
  '24c': { title: 'Studio 24c', file: 'OM_2777700403_Studio_24c_EN.pdf', bg: 'OM_2777700403_Studio-24c_11112023_BG.pdf', off: 2, group: 'Small interfaces' },
  '26c': { title: 'Studio 26c', file: 'OM_2777700404_Studio-26c_EN.pdf', bg: 'OM_Studio-68c-26c_11112023_BG.pdf', off: 2, group: 'Small interfaces' },
  Logic: { title: 'The console controls Logic', file: 'SUP_StudioLive-Series-III-Mackie-Control-Emulation-DAW-Control-Addendum_EN.pdf', off: 2, group: 'Mac and recording' },
  'Pro Tools': { title: 'The console controls Pro Tools', file: 'SUP_StudioLive-Series-III-HUI-DAW-Control-Addendum_EN.pdf', off: 2, group: 'Mac and recording' },
  'crossover': { title: 'The dbx VENU360 crossover: the full manual', file: 'DriveRack_VENU360_Manual_5058681-C.pdf', off: 2, group: 'Speakers' },
  'crossover quick': { title: 'The dbx VENU360 crossover: quick start', file: 'VENU360_Quick_Start_5041207-B.pdf', off: 0, group: 'Speakers' },
  'PSE': { title: 'PSE: less noise and feedback', file: 'waves-plugins/pse.pdf', off: 1, group: 'Waves plugins' },
  'Tune': { title: 'Waves Tune Real-Time', file: 'waves-plugins/Waves-Tune-Real-Time.pdf', off: 0, group: 'Waves plugins' },
  'C6': { title: 'C6', file: 'waves-plugins/C6.pdf', off: 0, group: 'Waves plugins' },
  'F6': { title: 'F6', file: 'waves-plugins/F6.pdf', off: 0, group: 'Waves plugins' },
  'Silk Vocal': { title: 'Silk Vocal', file: 'waves-plugins/Silk-Vocal.pdf', off: 0, group: 'Waves plugins' },
  'VEQ4': { title: 'VEQ4', file: 'waves-plugins/VEQ4.pdf', off: 0, group: 'Waves plugins' },
  'CLA-76': { title: 'CLA-76', file: 'waves-plugins/CLA-76.pdf', off: 0, group: 'Waves plugins' },
  'Vocal Rider': { title: 'Vocal Rider', file: 'waves-plugins/Vocal-Rider.pdf', off: 0, group: 'Waves plugins' },
  'Smack Attack': { title: 'Smack Attack', file: 'waves-plugins/Smack-Attack.pdf', off: 0, group: 'Waves plugins' },
  'SSL': { title: 'SSL G-Channel', file: 'waves-plugins/SSLChannel.pdf', off: 0, group: 'Waves plugins' },
  'Bass Rider': { title: 'Bass Rider', file: 'waves-plugins/Bass-Rider.pdf', off: 0, group: 'Waves plugins' },
  'BB Tubes': { title: 'Magma BB Tubes', file: 'waves-plugins/BB-Tubes.pdf', off: 0, group: 'Waves plugins' },
  'Lil Tube': { title: 'Magma Lil Tube', file: 'waves-plugins/Lil-Tube.pdf', off: 0, group: 'Waves plugins' },
  'OneKnob': { title: 'OneKnob', file: 'waves-plugins/OneKnob-Series.pdf', off: 0, group: 'Waves plugins' },
  'H-Reverb': { title: 'H-Reverb', file: 'waves-plugins/H-Reverb.pdf', off: 0, group: 'Waves plugins' },
  'H-Delay': { title: 'H-Delay', file: 'waves-plugins/H-Delay.pdf', off: 0, group: 'Waves plugins' },
  'DeEsser': { title: 'DeEsser', file: 'waves-plugins/DeEsser.pdf', off: 0, group: 'Waves plugins' },
  'Waves Harmony': { title: 'Waves Harmony', file: 'waves-plugins/Waves-Harmony.pdf', off: 0, group: 'Waves plugins' },
  'Waves': { title: 'Waves: common to all plugins', file: 'waves-plugins/Waves-System-Guide.pdf', off: 0, group: 'Waves plugins' },
};
// The Studio One manual is not a PDF. It is the help that came with the program and stays where Studio One put it on this Mac.
export const WEB = { s1: process.env.AUDIOSYSTEM_S1HELP || path.join(os.homedir(), 'Library/Application Support/PreSonus/Studio One 5/Extensions/presonus.studioone5.en.help/help/en') };
export const HELP = { '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg' };
const SECTIONS = { Setup: 'Setup', Recording: 'Recording', Editing: 'Editing', Arranging: 'Arranging', Mixing: 'Mixing', Mastering: 'Mastering (Project)', Show: 'Show: on stage', 'Saving, Import and Export': 'Saving, import and export', Automation: 'Automation', 'Built-In_Effects': 'Effects', Fundamentals: 'Basics', Pages: 'The pages', Getting_Started: 'Installing', The_Browser: 'The browser', Control_Link: 'Control from devices', 'Built-In_Instruments': 'Instruments', Score_Editor: 'Scores', Video_Playback_and_Sync: 'Video' };
const topicsOf = new Map(); // read once: the list of chapters does not change while the program runs
export function topics(web) {
  if (topicsOf.has(web)) return topicsOf.get(web); const root = path.join(WEB[web], 'Content'), out = [];
  try { for (const [dir, name] of Object.entries(SECTIONS)) { const d = [dir, `${dir}_Topics`].find((x) => fs.existsSync(path.join(root, x))); if (!d) continue; for (const f of fs.readdirSync(path.join(root, d)).filter((x) => x.endsWith('.htm')).sort((a, b) => b.startsWith('Chapter') - a.startsWith('Chapter') || a.localeCompare(b))) out.push({ id: f.slice(0, -4).replaceAll(' ', '_'), f: `Content/${d}/${f}`, t: (/<title>([^<]+)/.exec(fs.readFileSync(path.join(root, d, f), 'utf8'))?.[1] || f.slice(0, -4)).replace(/&#160;|&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(), g: name }); } } catch { return []; }
  if (out.length) topicsOf.set(web, out); return out;
}
// A file of that help, and nothing outside its folder. The pages come without their scripts; a link to the internet opens apart.
export function helpFile(web, rel) { if (!Object.hasOwn(WEB, web)) return null; const f = path.resolve(WEB[web], rel); return f.startsWith(WEB[web] + path.sep) && HELP[path.extname(f).toLowerCase()] ? f : null; }
export const helpPage = (html) => html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<a\b(?=[^>]*\bhref="https?:)/gi, '<a target="_blank" rel="noopener noreferrer"');
export const CARE = { /*=word*/'safe': 'safe', 'with care': 'care', 'outside services': 'off', 'only look': 'look' };
const plain = (s) => s.replace(/[*`]/g, '').trim();
const idOf = (s) => createHash('sha1').update(s).digest('hex').slice(0, 8); // the same while the title is the same, wherever the rule stands in the file

// "console 113, 24R 9, switch, Studio One 5 Mixing_Down" → [{ book, page }], or { book, topic } for the manual that has chapters instead of pages. A name may have spaces, the page is the last number.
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
    if (m[1] === 'When') e.when = plain(v); else if (m[1] === 'Sign') e.alerts = v.split(',').map((x) => x.trim()).filter(Boolean); else if (m[1] === 'Attention') e.care = CARE[v] || 'care'; else if (m[1] === 'Why') e.why = plain(v);
    else if (m[1] === 'Page') e.pages = pages(v).filter((p) => p.book); else if (m[1] === 'See') e.links = [...v.matchAll(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g)].map((x) => ({ text: x[1], url: x[2] }));
  }
  return out;
}
export const matches = (pattern, id) => (pattern.endsWith('*') ? id.startsWith(pattern.slice(0, -1)) : pattern === id);
const stems = (s) => [...new Set((s.toLowerCase().match(/[\p{L}\d]+/gu) || []).filter((w) => w.length > 2 || /\d/.test(w)).map((w) => w.slice(0, 5)))];

// The first table under a heading, as rows of plain words.
export function table(text, heading) { const part = text.split(/^## /m).find((x) => x.startsWith(heading)); if (!part) return []; const plain = (x) => x.replace(/\*\*|`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim().replace(/^❓$/, 'not known').replace(/❓\s*/g, ''); return part.split('\n').filter((l) => /^\|/.test(l) && !/^\|[\s:|-]+\|$/.test(l)).map((l) => l.replace(/^\||\|\s*$/g, '').split('|').map(plain)); }

export class Guide {
  constructor(kb) { this.files = [path.join(kb, 'library', 'guide.md'), path.join(import.meta.dirname, '../guide.md')]; // our own rules, and until there are any, the starter set
    this.dir = path.join(kb, 'manuals'); this.rules = []; this.stamp = -1; this.at = 0; }
  read(t = Date.now()) { // looks at the file at most every 2 s; a file that is being saved or missing leaves the old rules
    if (t - this.at < 2000 && this.stamp >= 0) return this.rules; this.at = t;
    for (const f of this.files) { // a guide in another language has fields, but none that we know: then the next one is read
      if (this.from === this.files[0] && f !== this.from) break;
      try { const m = fs.statSync(f).mtimeMs; if (f === this.from && m === this.stamp) break; const text = fs.readFileSync(f, 'utf8'), r = parse(text), ours = r.length && (r.some((x) => x.when) || !/^\*\*\S[^*]*:\*\*/m.test(text)); if (!ours && f !== this.from) continue; if (ours) this.rules = r; this.from = f; this.stamp = m; break; } catch {}
    } return this.rules;
  }
  get key() { this.read(); return `${this.rules.length}-${Math.round(this.stamp)}`; }
  for(id) { return this.read().filter((r) => r.alerts.some((p) => matches(p, id))).map((r) => r.id); }
  // A word that stands in few rules says more than one that stands everywhere (“channel”, “sound”).
  search(q, n = 4) { const w = stems(q), R = this.read().map((r) => ({ id: r.id, g: r.group.toLowerCase(), t: r.title.toLowerCase(), k: r.when.toLowerCase(), b: `${r.steps.join(' ')} ${r.why}`.toLowerCase() })); if (!w.length) return []; const phrase = q.trim().toLowerCase();
    const rare = new Map(w.map((x) => [x, Math.log(1 + R.length / (1 + R.filter((r) => `${r.t} ${r.k}`.includes(x)).length))]));
    return R.map((r) => { let score = 0, found = 0; for (const x of w) { const a = r.t.includes(x), b = r.k.includes(x), c = r.b.includes(x), d = r.g.includes(x); if (a || b || c || d) found++; score += (a * 4 + b * 3 + c * 0.7 + d * 2) * rare.get(x); } if (phrase.length > 3 && r.k.includes(phrase)) score += 6; return { id: r.id, score: score * (found / w.length) }; }).filter((x) => x.score >= 2).sort((a, b) => b.score - a.score).slice(0, n).map((x) => x.id); }
  books() { return Object.entries(BOOKS).map(([id, b]) => ({ id, title: b.title, group: b.group, off: b.off || 0, ...(b.web ? { web: b.web, topics: topics(b.web), here: topics(b.web).length > 0 } : b.file ? { file: b.file, here: fs.existsSync(path.join(this.dir, b.file)), ...(b.bg && fs.existsSync(path.join(this.dir, b.bg)) && { bg: b.bg }) } : { url: b.url, at: b.at || null }) })); }
  versions() { try { const [, ...rows] = table(fs.readFileSync(path.join(this.dir, '../projects/updates-after-holidays.md'), 'utf8'), 'The list'); return rows.map(([what, have, last, good, risk]) => ({ what, have, last, good, risk })); } catch { return []; } }
  // Only a manual from the list above can be asked for; a name never reaches the disk as a path.
  path(name) { return Object.values(BOOKS).some((b) => b.file === name || b.bg === name) ? path.join(this.dir, name) : null; }
}
