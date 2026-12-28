#!/usr/bin/env node
/* Nothing may be lost in the redesign: every element id, tab, server route and page of the program must have a line in
 * projects/redesign.md. Only reads. Run: ~/.local/node/bin/node tools/redesign-check.mjs */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), read = (p) => readFileSync(join(root, p), 'utf8');
const map = read('projects/redesign.md'), html = read('monitor/ui/index.html'), server = read('monitor/server.mjs');
const known = new Set([...map.matchAll(/`([^`]+)`/g)].map((m) => m[1]));
const uniq = (text, re) => [...new Set([...text.matchAll(re)].map((m) => m[1]))];

// ids in the fixed part of the page, before the script that fills it
const page = html.slice(html.indexOf('<body'), html.indexOf('<script src="/live.js"'));
const need = {
  'елементи на екрана': uniq(page, /\sid="([\w-]+)"/g),
  'раздели': uniq(page, /data-tab="?(\w+)"?/g),
  'адреси на сървъра': uniq(server, /pathname === '(\/[\w/-]+)'/g),
  'отделни страници': uniq(server, /'?(\/(?:phone|ears|screen|pair))'?\b/g),
};
let missing = 0;
for (const [what, list] of Object.entries(need)) {
  const gone = list.filter((x) => !known.has(x));
  missing += gone.length;
  console.log(`${what}: ${list.length - gone.length} от ${list.length}${gone.length ? `   ЛИПСВАТ: ${gone.join(', ')}` : ''}`);
}
const all = new Set(Object.values(need).flat());
const stale = [...known].filter((x) => /^\/api\//.test(x) && !all.has(x));
if (stale.length) console.log(`В картата, но не и в програмата: ${stale.join(', ')}`);
process.exit(missing ? 1 : 0);
