// gap.mjs: the time in which the program was not running. A page of the diary with a hole in it must say so, else silence looks like "nothing happened".
import fs from 'node:fs'; import os from 'node:os';
const REPORTS = '/Library/Logs/DiagnosticReports';
// last = when the program last wrote something. Returns { from, to, mac, forced } or null. mac = when the Mac was started, if that was in the gap; forced = macOS has written a report of a forced switching off.
export function gapOf(last, { now = Date.now(), boot = now - os.uptime() * 1000, reports = () => fs.readdirSync(REPORTS), least = 600000 } = {}) {
  if (!last || now - last < least) return null; const mac = boot > last ? boot : null; let forced = false;
  if (mac) try { const at = (f) => { const m = /(\d{4}-\d\d-\d\d)-(\d\d)(\d\d)(\d\d)/.exec(f); return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}`) : 0; }; forced = reports().some((f) => /^(forceReset|panic)/i.test(f) && at(f) > last - 60000 && at(f) <= now); } catch {}
  return { from: last, to: now, mac, forced };
}
