#!/usr/bin/env node
/* stand-in-x32.mjs: a small program that answers like an X32, so that the reader can be tried without a console. The names are invented and it makes no sound.
 *
 *   node tools/stand-in-x32.mjs [port]        10023 if you do not say another
 *
 * It answers as Patrick-Gilles Maillot has described it. A real console may do something differently, so a success here is not yet a success there.
 * It also counts everything that tries to change a setting: a reader that only asks leaves this number at zero.
 */
import dgram from 'node:dgram'; import { encode, decode } from '../lib/osc.mjs';
const two = (n) => String(n).padStart(2, '0'), NAMES = ['Voice 1', 'Voice 2', 'Voice 3', 'Pastor', 'Guitar', 'Bass', 'Piano L', 'Piano R', 'Kick', 'Snare', 'Hat', 'Tom', 'Drums L', 'Drums R', 'Choir L', 'Choir R'];
export function settings() {
  const S = new Map([['/main/st/mix/on', 1], ['/-show/prepos/current', 3], ['/-show/showfile/scene/003/name', 'Sunday']]);
  ['1-8', '9-16', '17-24', '25-32'].forEach((g, i) => { S.set(`/config/routing/IN/${g}`, i); S.set(`/config/routing/CARD/${g}`, i < 3 ? i : 21); }); ['1-4', '5-8', '9-12', '13-16'].forEach((g, i) => S.set(`/config/routing/OUT/${g}`, 20 + (i >> 1)));
  for (let n = 1; n <= 16; n++) { const b = `/bus/${two(n)}`; S.set(`${b}/config/name`, n <= 4 ? `Ears ${n}` : ''); S.set(`${b}/mix/on`, 1); S.set(`${b}/mix/st`, 0); S.set(`/outputs/main/${two(n)}/src`, n <= 4 ? 3 + n : n === 15 ? 1 : n === 16 ? 2 : 0); }
  for (let n = 1; n <= 32; n++) { const c = `/ch/${two(n)}`, used = n <= NAMES.length; S.set(`${c}/config/name`, NAMES[n - 1] || ''); S.set(`${c}/config/source`, used ? n : 0); S.set(`${c}/mix/on`, used && n !== 12 ? 1 : 0); S.set(`${c}/mix/fader`, used ? 0.7 : 0); S.set(`${c}/mix/st`, used ? 1 : 0); for (let b = 1; b <= 16; b++) S.set(`${c}/mix/${two(b)}/on`, used && b <= 4 && (n + b) % 3 ? 1 : 0); }
  return S;
}
const arg = (v) => { if (typeof v === 'string') return [`s`, encode(v)]; const b = Buffer.alloc(4); if (Number.isInteger(v)) { b.writeInt32BE(v); return ['i', b]; } b.writeFloatBE(v); return ['f', b]; }, message = (a, ...v) => { const p = v.map(arg); return Buffer.concat([encode(a), encode(`,${p.map((x) => x[0]).join('')}`), ...p.map((x) => x[1])]); };
export class StandIn {
  constructor({ lose = 0 } = {}) { Object.assign(this, { S: settings(), changes: 0, asked: 0, strange: [], lose, listeners: new Map(), meters: new Map() }); this.socket = dgram.createSocket('udp4'); this.socket.on('message', (b, from) => this.hear(b, from)); }
  open(port = 0, host = '127.0.0.1') { return new Promise((done, bad) => { this.socket.once('error', bad); this.socket.bind(port, host, () => { this.port = this.socket.address().port; this.timer = setInterval(() => this.beat(), 100); done(this); }); }); }
  send(b, to) { if (!this.shut) this.socket.send(b, to.port, to.address); }
  hear(b, from) {
    const m = decode(b), key = `${from.address}:${from.port}`; if (!m || this.away) return; this.asked++; if (this.lose && this.asked % this.lose === 0) return;
    if (m.address === '/info') return this.send(message('/info', 'V2.07', 'stand-in', 'X32', '4.06'), from); if (m.address === '/status') return this.send(message('/status', 'active', '127.0.0.1', 'stand-in'), from);
    if (m.address === '/xremote') return void this.listeners.set(key, { ...from, till: Date.now() + 10000 }); if (m.address === '/meters') return void this.meters.set(key, { ...from, till: Date.now() + 10000 });
    if (m.args.length) { this.changes++; return this.set(m.address, m.args[0]); } if (this.S.has(m.address)) return this.send(message(m.address, this.S.get(m.address)), from); this.strange.push(m.address); }
  // Somebody moves something on the console: everybody who has said /xremote hears about it.
  set(address, value) { this.S.set(address, value); const b = message(address, value), now = Date.now(); for (const [k, l] of this.listeners) if (l.till > now) this.send(b, l); else this.listeners.delete(k); }
  beat() { const now = Date.now(), live = [...this.meters].filter(([k, l]) => l.till > now || !this.meters.delete(k)); if (!live.length) return; const f = Buffer.alloc(4 + 96 * 4); f.writeInt32LE(96); for (let i = 0; i < 32; i++) f.writeFloatLE(i < NAMES.length ? 0.05 * (1.1 + Math.sin(now / 700 + i)) : 0, 4 + i * 4); const n = Buffer.alloc(4); n.writeInt32BE(f.length); const b = Buffer.concat([encode('/meters/1'), encode(',b'), n, f]); for (const [, l] of live) this.send(b, l); }
  close() { this.shut = true; clearInterval(this.timer); this.socket.close(); }
}
if (process.argv[1]?.endsWith('stand-in-x32.mjs')) { const x = await new StandIn().open(Number(process.argv[2]) || 10023); console.log(`Answers like an X32 on 127.0.0.1:${x.port}. In site.json: "devices": { "desk": { "host": "127.0.0.1:${x.port}" } }. Ctrl+C stops it.`); }
