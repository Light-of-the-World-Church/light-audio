#!/usr/bin/env node
// release.mjs "what is new, in a sentence": tests this folder, tries it apart, and only then offers it on the screen (button “New version”).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { spawn } from 'node:child_process'; import { stamp, trial, appHash, partsHash } from '../lib/version.mjs';
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), note = process.argv[2]; if (!note) { console.error('Write what is new: release.mjs "…"'); process.exit(1); }
const part = (...a) => new Promise((done) => { const c = spawn(process.execPath, ['--test', ...a, 'test.mjs', 'test-new.mjs'], { cwd: dir }); let out = ''; c.stdout.on('data', (d) => (out += d)); c.on('close', (status) => done({ status, out })); }); // two halves at the same time; together they are all the tests
const slow = '/^(guide|web)/', both = await Promise.all([part(`--test-name-pattern=${slow}`), part(`--test-skip-pattern=${slow}`)]); if (both.some((t) => t.status !== 0)) { console.error(both.flatMap((t) => t.out.split('\n').filter((l) => /^(✖|ℹ (pass|fail))/.test(l))).join('\n')); process.exit(1); } console.log(both.map((t) => t.out.match(/^ℹ pass \d+/m)?.[0]).join(', '));
fs.writeFileSync(path.join(dir, 'ui/pages.js'), `// Written by tools/release.mjs. The pages in app/ have this sign: ${appHash(dir)}\n`);
fs.writeFileSync(path.join(dir, 'lib/sign.mjs'), `// Written by tools/release.mjs. The cards in devices/ and the readers in readers/ have this sign: ${partsHash(dir)}\n`);
const bad = await trial(dir); if (bad) { console.error('It does not start:', bad); process.exit(1); }
const f = path.join(dir, 'version.json'); fs.writeFileSync(f + '.new', JSON.stringify({ ...stamp(dir), at: Date.now(), note }, null, 1)); fs.renameSync(f + '.new', f); console.log('Offered version', stamp(dir).v);
