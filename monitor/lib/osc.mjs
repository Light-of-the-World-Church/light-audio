// osc.mjs: OSC over UDP for readers that only ask. In OSC the same address asks when it stands alone and changes when a value stands behind it, so the guard is this:
// a packet leaves only if its address is on the list of the reader AND it carries no value. The few questions that need a word (such as “which meters”) are on a second list, word by word.
import dgram from 'node:dgram'; import { EventEmitter } from 'node:events';
const pad = (b) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]), text = (s) => pad(Buffer.from(String(s), 'latin1'));
export function encode(address, words = []) { return Buffer.concat([text(address), ...(words.length ? [text(`,${'s'.repeat(words.length)}`), ...words.map(text)] : [])]); }
// { address, args } or null when it is not OSC. Numbers are big-endian, texts end with a zero and are filled up to four bytes.
export function decode(b) {
  let i = 0; const str = () => { const e = b.indexOf(0, i); if (e < 0) throw new Error('no end'); const s = b.toString('utf8', i, e); i = e + 4 - (e % 4); return s; };
  try { const address = str(); if (!address.startsWith('/')) return null; if (i >= b.length) return { address, args: [] }; const tags = str(); if (tags[0] !== ',') return null; const args = []; for (const t of tags.slice(1)) { if (t === 'i') { args.push(b.readInt32BE(i)); i += 4; } else if (t === 'f') { args.push(b.readFloatBE(i)); i += 4; } else if (t === 's') args.push(str()); else if (t === 'b') { const n = b.readInt32BE(i); if (n < 0 || i + 4 + n > b.length) return null; args.push(b.subarray(i + 4, i + 4 + n)); i += 4 + n + ((4 - (n % 4)) % 4); } else return null; } return { address, args }; } catch { return null; }
}
// may = regular expressions of addresses that may be asked; words = [[address, word], …] that may leave together. Everything else stays here and is said ('blocked').
export class OscAsker extends EventEmitter {
  constructor({ host, port, may = [], words = [] }) { super(); Object.assign(this, { host, port, may, words, blocked: 0 }); const s = this.socket = dgram.createSocket('udp4'); s.on('error', (e) => this.emit('broke', e)); s.on('message', (b, from) => { if (from.port !== port) return; const m = decode(b); if (m) this.emit('answer', m.address, m.args); }); }
  allowed(address, words = []) { return typeof address === 'string' && (words.length ? words.length === 1 && this.words.some(([a, w]) => a === address && w === words[0]) : this.may.some((re) => re.test(address))); }
  ask(address, ...words) { if (this.closed) return false; if (!this.allowed(address, words)) { this.blocked++; this.emit('blocked', address); return false; } this.socket.send(encode(address, words), this.port, this.host, (e) => { if (e && !this.closed) this.emit('broke', e); }); return true; }
  close() { if (this.closed) return; this.closed = true; this.removeAllListeners(); this.socket.close(); }
}
