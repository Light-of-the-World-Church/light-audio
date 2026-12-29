#!/usr/bin/env node
/* lang.mjs: the program is written in English. A copy in another language is made from it with a dictionary, lang/<code>.json:
 *
 *   node tools/lang.mjs bg <empty folder>     makes the copy that a church can run
 *   node tools/lang.mjs check                 every text has a translation, and no translation is left over
 *
 * A text is a whole string, a whole `template` or a piece of text in a page, never half a sentence: other languages have another word order.
 * In a template the pieces ${...} are numbered: "${n} channels are silent" stands in the dictionary as "{0} channels are silent", and the translation may move {0}.
 * The dictionary: { "app/live.js": { "Now": "Сега" } }. The same English with two meanings in one file gets a note in front of the string,
 * and the note stands behind the text in the dictionary: / *=many* /'urgent' (without the spaces) is "urgent#many". The copy does not carry the note.
 * Under "=" stand the texts that are the same in both languages.
 * A file that is all words is translated as a whole: lang/bg.guide.md takes the place of guide.md.
 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const REGEX_AFTER = /(?:^|[=(,:;!&|?{}[+\-*%~^<>]|\b(?:return|typeof|case|in|of|do|else|void|delete|throw|new|await|yield))\s*$/;
// The strings, templates, regular expressions and names in a piece of JavaScript, each with its place. A template inside a template comes by itself.
export function lex(src, from = 0, to = src.length) {
  const out = []; let i = from, code = '';
  const template = (start) => { // start = the place after the opening `
    const holes = []; let j = start;
    while (j < to) { const c = src[j]; if (c === '\\') { j += 2; continue; } if (c === '`') break; if (c === '$' && src[j + 1] === '{') { const end = body(j + 2); holes.push([j, end + 1]); j = end + 1; continue; } j++; }
    out.push({ kind: 'template', from: start, to: j, holes }); return j + 1;
  };
  const body = (start) => { let j = start, depth = 0, seen = ''; // code inside ${ }: gives the place of its closing bracket
    while (j < to) { const c = src[j]; if (c === '}' && !depth) return j; if (c === '{') depth++; if (c === '}') depth--; const next = token(j, seen); if (next > j) { seen = 'x'; j = next; continue; } seen += c; j++; } return j; };
  const token = (j, before) => { const c = src[j], two = src.slice(j, j + 2);
    if (two === '//') { const e = src.indexOf('\n', j); return e < 0 || e > to ? to : e; } if (two === '/*') { const e = src.indexOf('*/', j + 2); return e < 0 ? to : e + 2; }
    if (c === "'" || c === '"') { let e = j + 1; while (e < to && src[e] !== c && src[e] !== '\n') e += src[e] === '\\' ? 2 : 1; out.push({ kind: 'string', quote: c, from: j + 1, to: e }); return e + 1; }
    if (c === '`') return template(j + 1);
    if (c === '/' && REGEX_AFTER.test(before)) { let e = j + 1, set = false; while (e < to && (src[e] !== '/' || set) && src[e] !== '\n') { if (src[e] === '\\') e++; else if (src[e] === '[') set = true; else if (src[e] === ']') set = false; e++; } out.push({ kind: 'regex', from: j + 1, to: e }); return e + 1; }
    const w = /^[\p{L}$_][\p{L}\p{N}$_]*/u.exec(src.slice(j, j + 60)); if (w && !/[\p{L}\p{N}$_]$/u.test(before.slice(-1))) { if (/[^\x00-\x7f]/.test(w[0])) out.push({ kind: 'name', from: j, to: j + w[0].length }); if (/^(?:return|typeof|case|in|of|do|else|void|delete|throw|new|await|yield)$/.test(w[0])) return -1; return j + w[0].length; }
    return j; };
  if (!from && src.startsWith('#!')) i = src.indexOf('\n');
  while (i < to) { const n = token(i, code); if (n > i) { code = src[n - 1] === '`' || /["'/]/.test(src[n - 1]) ? 'x' : src.slice(Math.max(from, i), n).replace(/^\/[/*][^]*/, code); i = n; continue; } if (n === -1) { const w = /^\w+/.exec(src.slice(i, i + 12))[0]; code = w; i += w.length; continue; } code = (code + src[i]).slice(-40); i++; }
  return out;
}
const SKIP_TAG = /^(?:script|style)$/i, TEXT_ATTR = /\b(?:title|placeholder|aria-label|alt|content|label|lang)="([^"]*)"/g;
function lexHtml(src) { // the text between two tags, the attributes that people see, and the scripts inside the page
  const out = []; let i = 0;
  while (i < src.length) {
    if (src.startsWith('<!--', i)) { i = src.indexOf('-->', i) + 3; continue; }
    if (src[i] === '<') { let e = i + 1, q = ''; while (e < src.length && (q || src[e] !== '>')) { if (q) { if (src[e] === q) q = ''; } else if (src[e] === '"' || src[e] === "'") q = src[e]; e++; }
      const tag = src.slice(i, e + 1); for (const m of tag.matchAll(TEXT_ATTR)) { const at = i + m.index + m[0].indexOf('"') + 1; out.push({ kind: 'text', from: at, to: at + m[1].length }); }
      const name = /^<(\w+)/.exec(tag)?.[1]; i = e + 1; if (name && SKIP_TAG.test(name)) { const end = src.toLowerCase().indexOf(`</${name.toLowerCase()}`, i); if (/script/i.test(name)) out.push(...lex(src, i, end)); i = end; } continue; }
    const e = src.indexOf('<', i), end = e < 0 ? src.length : e, t = src.slice(i, end), a = t.length - t.trimStart().length; if (t.trim()) out.push({ kind: 'text', from: i + a, to: i + t.trimEnd().length }); i = end;
  }
  return out;
}
const lexOther = (src) => [...src.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((m) => ({ kind: 'string', quote: '"', from: m.index + 1, to: m.index + 1 + m[1].length })); // json, Objective-C, css, sh

// A text with tags in it is cut at the tags, so the dictionary has words and not markup. The holes of a template never count as a tag.
const TAG = /<\/?[a-zA-Z][^>]*(?:>|$)|^[^<>]*="[^"<>]*"[^<>]*>/g, ATTR = /\b(?:title|placeholder|aria-label|alt|label|content)="([^"]*)(?:"|$)/g;
function cut(src, p) {
  if (p.kind !== 'string' && p.kind !== 'template') return [p];
  let t = src.slice(p.from, p.to); for (const [a, b] of p.holes || []) t = t.slice(0, a - p.from) + '\u0001'.repeat(b - a) + t.slice(b - p.from); const tags = [...t.matchAll(TAG)]; if (!tags.length) return [p];
  const out = [], add = (a, b) => { const x = t.slice(a, b), l = x.length - x.trimStart().length, r = x.trimEnd().length; if (r > l) out.push({ ...p, from: p.from + a + l, to: p.from + a + r, ...(p.holes && { holes: p.holes.filter(([h, e]) => h >= p.from + a + l && e <= p.from + a + r) }) }); };
  let at = 0; for (const m of tags) { add(at, m.index); for (const v of m[0].matchAll(ATTR)) { const a = m.index + v.index + v[0].indexOf('"') + 1; add(a, a + v[1].length); } at = m.index + m[0].length; } add(at, t.length); return out;
}
export const pieces = (file, src) => (/\.(m?js)$/.test(file) ? lex(src) : /\.html$/.test(file) ? lexHtml(src) : lexOther(src)).flatMap((p) => cut(src, p)).sort((a, b) => a.from - b.from);
// What stands in the dictionary for a piece: the holes of a template are numbered.
export function keyOf(src, p) { if (!p.holes?.length) return src.slice(p.from, p.to); let s = '', at = p.from; p.holes.forEach(([a, b], n) => { s += `${src.slice(at, a)}{${n}}`; at = b; }); return s + src.slice(at, p.to); }

const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Everything that has words for people.
export const FILES = ['server.mjs', 'test.mjs', 'test-new.mjs', ...['lib', 'app'].flatMap((d) => fs.readdirSync(path.join(HERE, d)).filter((f) => /\.(m?js|html|css)$/.test(f)).sort().map((f) => `${d}/${f}`)), ...fs.readdirSync(path.join(HERE, 'readers')).filter((f) => f.endsWith('.mjs')).sort().map((f) => `readers/${f}`), ...fs.readdirSync(path.join(HERE, 'devices')).sort().map((f) => `devices/${f}`), 'topology.example.json', 'tools/topology.mjs', 'tools/app.m', 'tools/build-app.sh', 'tools/release.mjs', 'tools/unread.mjs', 'tools/api-shape.mjs', 'replay/incident-2026-12-22.json', 'ui/app.webmanifest'];
export const dictionary = (code) => { try { return JSON.parse(fs.readFileSync(path.join(HERE, 'lang', `${code}.json`), 'utf8')); } catch { return {}; } };
// The pieces of one file with their names in the dictionary. A regular expression begins with "/", so that it is never taken for a sentence.
export const named = (file, src) => pieces(file, src).map((p) => { const note = p.kind === 'string' || p.kind === 'template' ? /\/\*=([\w-]+)\*\/$/.exec(src.slice(Math.max(0, p.from - 41), p.from - 1)) : null; return { ...p, k: `${p.kind === 'regex' ? '/' : ''}${keyOf(src, p)}${note ? `#${note[1]}` : ''}`, ...(note && { cut: p.from - 1 - note[0].length }) }; });
export function translate(file, src, dict, used) {
  const D = dict[file]; if (!D) return src; const P = named(file, src).filter((p) => p.k);
  const put = (p) => { if (!Object.hasOwn(D, p.k)) return null; used?.add(`${file}|${p.k}`); const t = p.kind === 'regex' ? D[p.k].slice(1) : D[p.k]; return p.holes?.length ? t.replace(/\{(\d+)\}/g, (m, i) => (p.holes[i] ? '${' + range(p.holes[i][0] + 2, p.holes[i][1] - 1) + '}' : m)) : t; };
  const range = (from, to) => { let out = '', at = from; for (const p of P) { if (p.from < at || p.to > to) continue; const t = put(p); if (t === null) continue; out += p.cut === undefined ? src.slice(at, p.from) : src.slice(at, p.cut) + src[p.from - 1]; out += t; at = p.to; } return out + src.slice(at, to); };
  return range(0, src.length);
}
// What is wrong with a dictionary: an entry that no text uses any more, a text that repeats a translated one with another number of holes, and a sentence with no translation.
// A sentence is never code, even when it has only letters, spaces and a full stop, like a CSS selector.
const SENTENCE = (k) => /^\s*[A-Z“][\w’'“”-]*(?: [\w“”‘’'(),:;/–-]+)+[.?!…](?:\s|$)/.test(k) && !/[{}=<>]/.test(k.replace(/\{\d+\}/g, ''));
const CODE = (k) => !SENTENCE(k) && (!/[A-Za-z]{2}/.test(k) || !/[ .,:!?…]/.test(k.trim()) && !/^[A-Z][a-z]+$/.test(k) || /^\.{0,2}\/|^node:|charset=|^\(|^:|^[\w.{}/-]+\.\w{2,4}$|[?&]\w+=|[<>=;{}\\[\]|]{2}|=>|\b(?:const|px|var\(|flex|solid|function)\b|^[\w.#\-[\]=" *:>,()]*[.#[>=][\w.#\-[\]=" *:>,()]*$/.test(k));
// The rules in another language: the same rules in the same order, for the same warnings and with the same pages.
const WHOLE = 'guide.md', lines = (t) => t.slice(t.indexOf('\n## ')).split('\n').filter((l) => l.trim());
export function sameRules(en, other) { const A = lines(en), B = lines(other), kind = (l) => /^(#+|\d+\.|\*\*)/.exec(l)?.[1] || ''; if (A.length !== B.length) return [`${A.length} lines in English, ${B.length} in the translation`]; return A.flatMap((a, i) => { const b = B[i], v = (l) => l.replace(/^\*\*[^*]+\*\* ?/, ''), nums = (l) => (l.match(/\d+/g) || []).join(); return kind(a) !== kind(b) || (/^\*\*Sign:/.test(a) && v(a) !== v(b)) || (/^\*\*Page:/.test(a) && nums(a) !== nums(b)) ? [b.slice(0, 120)] : []; }); }
export function check(code) {
  const dict = dictionary(code), same = new Set(dict['='] || []), used = new Set(), left = [], bare = [], holes = [], n = (t) => (t.match(/\{\d+\}/g) || []).sort().join();
  for (const f of FILES) { const src = fs.readFileSync(path.join(HERE, f), 'utf8'); translate(f, src, dict, used); if (/^(?:lib|app|readers)\/|^server/.test(f)) for (const p of named(f, src)) if (p.kind !== 'regex' && p.kind !== 'name' && !Object.hasOwn(dict[f] || {}, p.k) && !CODE(p.k) && !same.has(p.k)) bare.push(`${f}: ${p.k.slice(0, 120)}`); }
  for (const [f, d] of Object.entries(dict)) if (f !== '=') for (const [k, t] of Object.entries(d)) { if (!used.has(`${f}|${k}`)) left.push(`${f}: ${k.slice(0, 120)}`); if (k[0] !== '/' && n(k) !== n(t)) holes.push(`${f}: ${k.slice(0, 120)}`); }
  const whole = path.join(HERE, 'lang', `${code}.${WHOLE}`), rules = fs.existsSync(whole) ? sameRules(fs.readFileSync(path.join(HERE, WHOLE), 'utf8'), fs.readFileSync(whole, 'utf8')) : [`there is no lang/${code}.${WHOLE}`];
  return { left, bare, holes, rules };
}
// The whole program in another language, in an empty folder. What has no translation stays in English.
export function build(code, to) {
  if (fs.existsSync(to) && fs.readdirSync(to).length) throw new Error(`${to} is not empty`); const dict = dictionary(code), skip = new Set(['lang', 'version.json', 'node_modules', 'monitor-data', '.DS_Store']);
  const copy = (d) => { fs.mkdirSync(path.join(to, d), { recursive: true }); for (const e of fs.readdirSync(path.join(HERE, d), { withFileTypes: true })) { if (skip.has(e.name)) continue; const f = path.join(d, e.name); if (e.isDirectory()) copy(f); else if (e.isFile()) { const from = path.join(HERE, f); if (dict[f] && FILES.includes(f)) fs.writeFileSync(path.join(to, f), translate(f, fs.readFileSync(from, 'utf8'), dict), { mode: fs.statSync(from).mode }); else fs.copyFileSync(from, path.join(to, f)); } } };
  copy('.'); const whole = path.join(HERE, 'lang', `${code}.${WHOLE}`); if (fs.existsSync(whole)) fs.copyFileSync(whole, path.join(to, WHOLE)); return to;
}
if (process.argv[1]?.endsWith('lang.mjs')) {
  const [what, to] = process.argv.slice(2);
  if (what === 'check') { const codes = fs.readdirSync(path.join(HERE, 'lang')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)); let bad = 0; for (const c of codes) { const r = check(c); for (const [k, say] of [['bare', 'has no translation'], ['left', 'is translated, but nobody says it any more'], ['holes', 'has other numbers in the translation'], ['rules', `is not like its rule in ${WHOLE}`]]) for (const x of r[k]) { bad++; console.log(`${c}: ${say}: ${x}`); } } console.log(bad ? `${bad} to repair` : 'Every text has its translation.'); process.exitCode = bad ? 1 : 0; }
  else if (/^[a-z]{2}$/.test(what || '') && to && fs.existsSync(path.join(HERE, 'lang', `${what}.json`))) console.log(`The copy is in ${build(what, to)}`); else { console.error('node tools/lang.mjs bg <empty folder>   or   node tools/lang.mjs check'); process.exitCode = 1; }
}
