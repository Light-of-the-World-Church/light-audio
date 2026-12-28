// ui-inventory.mjs: a list of everything a person can see or press in a folder of pages: element ids, actions, addresses, remembered choices and texts.
// golden/ui.json is the list of the look before the redesign (28.12.2026). test-ui.mjs checks that nothing from it is lost in app/.
//   node tools/ui-inventory.mjs ui > golden/ui.json
import fs from 'node:fs'; import path from 'node:path';
export const sources = (dir) => Object.fromEntries(fs.readdirSync(dir).filter((f) => /\.(html|js)$/.test(f)).sort().map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
const all = (t, re) => [...new Set([...t.matchAll(re)].map((m) => m[1]))].sort();
export function inventory(dir) {
  const S = sources(dir), t = Object.values(S).join('\n').replace(/^\s*\/\/.*$/gm, '').replace(/ \/\/ .*$/gm, ''); // the remarks in the code are not for the screen
  const texts = all(t, /([А-Яа-я„(][А-Яа-я0-9 ,.:;!?„“()\-–+%/]{8,}[А-Яа-я0-9.!?“)…])/g).map((x) => x.trim());
  return { ids: all(t, /\bid="([\w-]+)"/g), acts: all(t, /[\s"'`[]data-([a-z]+)[=\]\s"]/g), routes: all(t, /['"`(](\/(?:api|manual|help|pdfjs)\b[\w/]*)/g), prefs: all(t, /prefs\.(?:get|set)\('(\w+)'/g), texts: [...new Set(texts)] };
}
if (process.argv[1]?.endsWith('ui-inventory.mjs')) console.log(JSON.stringify(inventory(process.argv[2]), null, 1));
