// search.mjs: looks for answers in the church's own knowledge base (markdown files), section by section.
import fs from 'node:fs';
import path from 'node:path';
const SKIP = new Set(['snapshots', 'monitor', 'node_modules']);
export function loadSections(root) {
  const out = [];
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.name.startsWith('.') || SKIP.has(e.name)) continue; const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.md') && p !== path.join(root, 'library', 'guide.md')) split(p); /* the guide has its own search */ } };
  const split = (file) => { let title = path.basename(file); let body = []; const push = () => { const text = body.join(' ').replace(/[*`|#>]/g, ' ').replace(/\s+/g, ' ').trim(); if (text.length > 20) out.push({ file: path.relative(root, file), title, text }); body = []; };
    for (const l of fs.readFileSync(file, 'utf8').split('\n')) { const h = l.match(/^#{1,4}\s+(.*)/); if (h) { push(); title = h[1].replace(/[*`]/g, ''); } else body.push(l); } push(); };
  walk(root); return out;
}
const stems = (s) => [...new Set((s.toLowerCase().match(/[\p{L}\d]+/gu) || []).filter((w) => w.length > 2 || /\d/.test(w)).map((w) => w.slice(0, 5)))];
export function search(sections, query, n = 5) {
  const q = stems(query); if (!q.length) return [];
  return sections.map((s) => { const title = s.title.toLowerCase(), text = s.text.toLowerCase(); let score = 0; let found = 0; for (const w of q) { const a = title.includes(w), b = text.includes(w); if (a || b) found++; score += (a ? 4 : 0) + (b ? 1 : 0); } return { ...s, score: score * (found / q.length) }; })
    .filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, n)
    .map(({ file, title, text }) => { const low = text.toLowerCase(); const at = Math.max(0, Math.min(...q.map((w) => low.indexOf(w)).filter((i) => i >= 0), text.length) - 60); return { file, title, excerpt: (at ? '…' : '') + text.slice(at === text.length ? 0 : at, (at === text.length ? 0 : at) + 240) + '…' }; });
}
