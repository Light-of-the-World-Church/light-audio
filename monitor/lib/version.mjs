// version.mjs: a new version is offered on the screen only after tools/release.mjs has tested it and written version.json as the very last file.
// Before the change the new version runs apart for a moment (recorded data, another port). If it does not start, the old one simply goes on.
import fs from 'node:fs'; import os from 'node:os'; import net from 'node:net'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { spawn, execFileSync } from 'node:child_process';
const hash = (dir, files) => { const h = createHash('sha1'); for (const f of files) h.update(f).update(fs.readFileSync(path.join(dir, f))); return h.digest('hex').slice(0, 12); };
const list = (dir, sub, end) => fs.readdirSync(path.join(dir, sub)).filter((f) => end.test(f) && !f.startsWith('.')).sort().map((f) => `${sub}/${f}`);
export const appHash = (dir) => hash(dir, list(dir, 'app', /\.(html|js|css|png)$/)); // tools/release.mjs writes it in ui/pages.js, so a change in app/ is a new version for an older program too
export const partsHash = (dir) => hash(dir, [...list(dir, 'devices', /\.json$/), ...list(dir, 'readers', /\.mjs$/), 'topology.example.json']); // the same way through lib/sign.mjs: the cards and the readers are read at the start, so they need a whole new start
export const stamp = (dir) => { const code = hash(dir, ['server.mjs', ...list(dir, 'lib', /\.mjs$/)]), ui = hash(dir, list(dir, 'ui', /\.(html|js|css|png|webmanifest)$/)); return { code, ui, v: `${code}-${ui}` }; };

export class Versions {
  constructor(dir) { this.dir = dir; this.file = path.join(dir, 'version.json'); this.loaded = stamp(dir); this.v = this.loaded.v; this.offer = null; this.seen = 0; }
  look() { // true when the offer changed. The files are read again only when version.json is new.
    let at = 0; try { at = fs.statSync(this.file).mtimeMs; } catch { return false; } if (at === this.seen || this.offer?.busy) return false;
    try { const r = JSON.parse(fs.readFileSync(this.file, 'utf8')), s = stamp(this.dir); if (r.v !== s.v) return false; // still being copied: look again next time
      this.seen = at; const was = this.offer?.v; this.offer = s.v === this.v ? null : { v: s.v, note: String(r.note || '').slice(0, 400), at: r.at, kind: s.code === this.loaded.code ? 'ui' : 'full' }; return was !== this.offer?.v;
    } catch { return false; }
  }
  takeUi() { this.v = this.offer.v; this.loaded.ui = this.offer.v.split('-')[1]; this.offer = null; } // pages are read from disk, so nothing has to stop
}
// Only the window app starts the program again after it ends. Without it there is nobody to do so.
export const guarded = () => { try { return /(?:Light|Svetlina)Audio$/.test(execFileSync('/bin/ps', ['-o', 'comm=', '-p', String(process.ppid)], { encoding: 'utf8', timeout: 2000 }).trim()); } catch { return false; } };
const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function trial(dir, limit = 20000) { // null = it works, otherwise what went wrong
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'light-audio-')), port = await freePort(); let err = '', ended = null; const kids = [];
  const run = (args) => { const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', ...args], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] }); kids.push(p); p.stderr.on('data', (d) => { err = (err + d).slice(-600); }); return p; };
  try {
    let sign = ''; try { sign = /sign: ([0-9a-f]{12})/.exec(fs.readFileSync(path.join(dir, 'ui/pages.js'), 'utf8'))?.[1] || ''; } catch {} if (sign && sign !== appHash(dir)) return 'the pages are still being copied or are not complete'; // Dropbox may bring version.json first
    const parts = run(['--input-type=module', '-e', "import fs from 'node:fs'; for (const f of fs.readdirSync('lib')) if (f.endsWith('.mjs')) await import(process.cwd() + '/lib/' + f); process.exit(0)"]); const all = new Promise((r) => parts.on('exit', r));
    if (await Promise.race([all, wait(limit).then(() => 'late')]) !== 0) return `the parts do not load: ${err.trim().slice(-200) || 'no answer'}`;
    const p = run(['server.mjs', '--replay', '--port', String(port), '--data', path.join(tmp, 'data'), '--access', path.join(tmp, 'access.json'), '--minutes', '1']); p.on('exit', (c) => { ended = c; });
    const get = (u) => fetch(`http://127.0.0.1:${port}${u}`, { signal: AbortSignal.timeout(3000) }); const until = Date.now() + limit;
    while (Date.now() < until && ended === null) { await wait(300); try { const s = await get('/api/state'); if (s.status !== 200) continue; const d = await s.json(); if (!d.v) return 'the answer is not complete'; for (const u of ['/', '/api/guide', '/app/base.css', '/app/app.css', '/app/live.js', '/app/app.js', '/app/patch.js', '/app/plan.js', '/app/graph.js', '/app/manual.js', '/app/draft.js', '/api/days', '/phone', '/ears', '/screen', '/pair']) if ((await get(u)).status !== 200) return `${u} is missing`; return null; } catch {} }
    return ended === null ? 'does not answer in time' : `stopped by itself: ${err.trim().slice(-200)}`;
  } catch (e) { return e.message; } finally { for (const k of kids) k.kill('SIGKILL'); fs.rmSync(tmp, { recursive: true, force: true }); }
}
