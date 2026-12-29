#!/usr/bin/env node
/* topology.mjs: reads the description of a sound system and says what follows from it. Asks no device and changes nothing.
 *
 *   node tools/topology.mjs [topology.json]             in words: the roads, what stops with what, what can be read today, what has to be written
 *   node tools/topology.mjs [topology.json] --mermaid   a drawing for a README (GitHub shows it)
 *   node tools/topology.mjs --cards                      the table of all the cards for docs/your-system.md
 *   node tools/topology.mjs [topology.json] --json      for a program or an AI assistant
 *
 * Without a file it takes ../topology.json, and if there is none, topology.example.json. How the file is written: docs/your-system.md
 */
import fs from 'node:fs'; import path from 'node:path'; import { loadCards, study, channelsOf } from '../lib/topology.mjs';
const args = process.argv.slice(2), flag = (f) => args.includes(f), HERE = path.join(import.meta.dirname, '..'), file = args.find((a) => !a.startsWith('--')) || [path.join(HERE, '../topology.json'), path.join(HERE, 'topology.example.json')].find((f) => fs.existsSync(f));
export function draw(T, S) { const id = (x) => `d_${String(x).replace(/\W/g, '_')}`, text = (x) => String(x).replace(/["\n]/g, ' '), names = new Map(S.read.map((r) => [r.id, r.name])), D = T.devices || {};
  return ['flowchart LR', ...Object.keys(D).map((k) => (D[k].end ? `  ${id(k)}(["${text(D[k].end)}"])` : `  ${id(k)}["${text(k)}<br/>${text(names.get(k))}"]`)), ...(T.links || []).map((l) => `  ${id(l.from)} -->|"${text([l.by, channelsOf(l)].filter(Boolean).join(' '))}"| ${id(l.to)}`)].join('\n'); }
const TRIED = { tried: 'tried', written: 'a reader is written, not tried on a real one', described: 'described', idea: 'nobody knows yet', closed: 'not read, on purpose' };
export function table({ cards, kinds }) { const row = (c) => `| ${c.name} | ${TRIED[c.status]}${c.on ? ` (${c.on})` : ''} | ${c.way}${(c.source || []).map((u, i) => ` [${i + 1}](${u})`).join('')} |`, order = Object.keys(TRIED), sort = (o) => Object.values(o).sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name)); return ['| Device | State | How it is read |', '|---|---|---|', ...sort(cards).map(row), '', '| Connection | State | How it is read |', '|---|---|---|', ...sort(kinds).map((c) => row(c).replace(TRIED.closed, 'cannot be asked'))].join('\n'); }
export function words(S) {
  const out = [], head = (t) => out.push('', t), row = (t) => out.push(`  ${t}`), r = (x) => `${x[0]} to ${x[1]}`; out.push(S.name || 'A sound system without a name');
  if (S.wrong.length) { head('To correct in the file'); S.wrong.forEach(row); }
  head('The roads of the sound'); for (const f of S.roads) { row(`${f.what}: ${f.steps.map((s) => (s.link ? `→ ${s.link.map((l) => [l.name, channelsOf(l)].filter(Boolean).join(' ')).join(' and ') || '???'} →` : s.id)).join(' ')}`); row(`   ${f.devices} ${f.devices === 1 ? 'device' : 'devices'}, ${f.layers} layers on the way: ${f.steps.filter((s) => s.id && !s.end).map((s) => `${s.id} (${s.layers.join(' > ') || 'layers not known'})`).join(' | ')}`); }
  head('What stops with it'); for (const s of S.stops) row(`${s.id}: ${s.what.join(', ')}`);
  if (S.computers.length) { head('The numbers in the computer'); for (const c of S.computers) { row(`${c.id}: ${[c.in && `${c.in} in`, c.out && `${c.out} out`].filter(Boolean).join(', ')}`); for (const p of c.parts) row(`   ${p.by}: ${[p.in && `inputs ${r(p.in)}`, p.out && `outputs ${r(p.out)}`].filter(Boolean).join(', ')}`); } }
  head('What can be read today'); for (const x of S.read) { row(`${x.id} (${x.name}): ${x.says}`); if (x.careful) row(`   careful: ${x.careful}`); }
  if (S.ask.length) { head('Questions to a person'); S.ask.forEach(row); }
  head('The pages of the program'); row(S.fits.more.length ? S.fits.missing.length ? 'are drawn from this file: “Connections”, “Levels” and “Draft” too. The more a reader or “inside” says, the more of the road is seen.' : `show our five in detail, and next to them all devices, drawn from this file: ${S.fits.more.join(', ')} too` : S.fits.missing.length ? 'are drawn from this file, with what is read from these devices.' : 'were drawn for this arrangement');
  if (S.work.length) { head('What has to be written'); S.work.forEach((w, i) => row(`${i + 1}. ${w}`)); } return out.join('\n');
}
if (process.argv[1]?.endsWith('topology.mjs') && flag('--cards')) console.log(table(loadCards()));
else if (process.argv[1]?.endsWith('topology.mjs')) {
  let T; try { T = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`${file}: ${e.message}`); process.exit(2); }
  const S = study(T, loadCards()); console.log(flag('--json') ? JSON.stringify(S, null, 1) : flag('--mermaid') ? draw(T, S) : words(S)); process.exitCode = S.wrong.length ? 1 : 0;
}
