// disk.mjs: writing that can not stop the program. On a Sunday a full or unplugged disk must not take the eyes away:
// what could not be written stays in the memory, is tried again, and the program says so on the screen.
import fs from 'node:fs'; import path from 'node:path';
const DISK = new Set(['ENOSPC', 'EDQUOT', 'EROFS', 'EIO', 'ENXIO', 'ENODEV', 'ENOENT', 'EACCES', 'EPERM', 'ENOTDIR', 'EBUSY', 'EMFILE', 'ENFILE']);
const failed = new Map(); // what → { at, code, again }
export const diskBad = () => { const L = [...failed.values()].sort((a, b) => a.at - b.at); return L.length ? { at: L[0].at, code: L[0].code, files: L.length } : null; };
// Does `fn` and says whether it went. An error that is not of the disk is a mistake in the program and is not hidden.
export function attempt(what, fn, again = null, now = Date.now()) {
  try { fn(); failed.delete(what); return true; } catch (e) { if (!DISK.has(e.code)) throw e; const was = failed.get(what); if (!was) console.error(`disk: ${what}: ${e.code}`); failed.set(what, { at: was?.at || now, code: e.code, again }); return false; }
}
export const retry = () => { for (const [what, x] of [...failed]) if (x.again) attempt(what, x.again, x.again); };
const put = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', text); fs.renameSync(f + '.tmp', f); };
export const saveJson = (f, v) => { const go = () => put(f, JSON.stringify(v, null, 1)); return attempt(f, go, go); }; // the newest value is the one that is tried again
