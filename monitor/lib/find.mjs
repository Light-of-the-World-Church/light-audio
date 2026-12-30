// find.mjs: where the consoles are in the network. Their addresses may change every time they are switched on, because the router gives them out.
// Three sources, none of which sends anything: what a console announces about itself every ~3 s, where it was the last time,
// and with whom the other programs on this Mac (Universal Control) already talk.
import fs from 'node:fs'; import os from 'node:os'; import { saveJson } from './disk.mjs';

export const PORT = 53000;
const MODEL = { r24: /StudioLive 24R/i, c32: /StudioLive 32/i };

// An announcement of a console, or null. This Mac announces the console on its USB under the same name, but from a port of its own: that is not the way to the console.
export function announced(msg) {
  if (msg.length < 12 || msg.toString('latin1', 0, 2) !== 'UC' || msg.readUInt16LE(4) !== PORT) return null;
  const t = msg.toString('latin1'), id = Object.keys(MODEL).find((k) => MODEL[k].test(t)); return id ? { id } : null;
}
export const ownAddresses = () => Object.values(os.networkInterfaces()).flat().map((x) => x.address);
// 169.254.… is an address that a device gave itself, because nobody gave it a real one. The AVB network is full of them.
export const useful = (address, own = ownAddresses()) => !!address && !/^(169\.254|127|0)\./.test(address) && !own.includes(address);

// From `netstat -an -p tcp`: the consoles with which any program on this Mac talks now.
export function talkedTo(text, own = ownAddresses()) {
  const L = [...String(text || '').matchAll(/^tcp4?\s+\d+\s+\d+\s+\S+\s+(\d+\.\d+\.\d+\.\d+)\.(\d+)\s+ESTABLISHED/gm)].filter(([, a, p]) => Number(p) === PORT && useful(a, own)).map(([, a]) => a); return [...new Set(L)];
}

// Which of our two consoles answered. A name that says neither is not a reason to refuse it: a person may have changed it.
export function answered(id, flat) { const n = ['global/devicename', 'global/mixer_name'].map((k) => String(flat.get(k)?.value ?? '')).join(' '); return !MODEL[id] || MODEL[id].test(n) ? id : Object.keys(MODEL).find((k) => MODEL[k].test(n)) || id; }

// Where each console was found the last time. A file of its own on this Mac, so that the next start does not depend on site.json.
export class Addresses {
  constructor(file) { this.file = file; try { this.at = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.at = {}; } if (!this.at || typeof this.at !== 'object') this.at = {}; }
  of(id) { return this.at[id]?.host || null; }
  // Returns the old address, when it was another one.
  found(id, host, t = Date.now()) { const old = this.of(id); if (old === host) return null; this.at[id] = { host, at: t }; for (const k of Object.keys(this.at)) if (k !== id && this.at[k].host === host) delete this.at[k]; saveJson(this.file, this.at); return old; }
}

// What the program can say about a console that it does not see: does the network reach it at all, and is the console on.
//   deaf  not one announcement has come since it began to listen, not even those of this Mac
//   on    another program on this Mac talks with it
export function silence({ ear, others = [], missing = [], at = () => null, now = Date.now(), after = 25000 }) {
  if (!ear) return null; const on = missing.filter((id) => others.length >= missing.length || others.includes(at(id))); return { deaf: !ear.heard && now - ear.since > after, error: ear.error || null, on };
}
