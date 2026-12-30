// ucnet.mjs: READ-ONLY live connection to a StudioLive console (UCNet, TCP 53000).
// Every outgoing packet passes through allowed(). Parameter changes and scene recalls cannot get out.
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import dgram from 'node:dgram';
import net from 'node:net';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { flatten, dropPrivate, isPrivate, plain } from './state.mjs'; import { PORT, announced, answered, talkedTo, useful } from './find.mjs'; import { VENDOR } from './site.mjs';

const require = createRequire(import.meta.url);

// The whitelist. Same list as tools/snapshot.js. Meters ('UM') pass only when the user has allowed them.
export function allowed(bytes, { meters = false } = {}) {
  const code = bytes.subarray(6, 8).toString('latin1');
  const body = bytes.subarray(12).toString('latin1');
  if (code === 'KA') return true;
  if (code === 'JM') return /"id"\s*:\s*"(Subscribe|Unsubscribe)"/.test(body);
  if (code === 'FR') return /^..(List|Ftbr)/s.test(body);
  if (code === 'UM') return meters === true;
  return false;
}

export function guardedClient(host, { meters = false, onBlocked = () => {} } = {}) {
  const { Client } = require(path.join(VENDOR, '@featherbear/presonus-studiolive-api'));
  class ReadOnlyClient extends Client {
    handleRecvPacket(packet) { try { if (packet.subarray(6, 8).toString('latin1') === 'PL') { const l = parseList(packet.subarray(12)); if (l) this.emit('list', l); } return super.handleRecvPacket(packet); } catch (e) { this.badPackets = (this.badPackets || 0) + 1; } }
    async _writeBytes(bytes) {
      if (!allowed(bytes, { meters })) { onBlocked(bytes.subarray(6, 8).toString('latin1')); return; }
      return super._writeBytes(bytes);
    }
  }
  return new ReadOnlyClient({ host, port: 53000 }, { logLevel: 'fatal' });
}

// PL: the choices of a list have changed, for example when the other console is switched on. The path, a zero, then the choices, one per line.
export function parseList(body) { const end = body.indexOf(0); if (end < 1) return null; const name = body.toString('latin1', 0, end); if (!/^[\w./]+$/.test(name)) return null; const strings = body.toString('utf8', end).split(/[\n\0]+/).map((s) => s.replace(/^[\x01-\x1f]+/, '')).filter(Boolean); return { name: name.replace(/\./g, '/'), strings }; }

const MS_PATH = { LINE: 'line', RETURN: 'return', FXRETURN: 'fxreturn', TALKBACK: 'talkback', AUX: 'aux', FX: 'fxbus', SUB: 'sub', MAIN: 'main' };

const LISTED = /^stageboxsetup\/avb_src_\d+_\d+$/;
export class ConsoleLink extends EventEmitter {
  // host: where it was the last time or where site.json says. given: another address to try. more(): addresses from other sources, asked only while the console is not found.
  constructor({ id, host, given = null, more = async () => [], meters = false, reach = probe, client = guardedClient }) { super(); Object.assign(this, { id, host, given, more, meters, reach, make: client, at: null, wrong: new Map(), flat: new Map(), online: false, blocked: [], tries: 0, tried: 0, stopped: false }); }
  start() { this.#attempt(); return this; }
  // The console has said where it is. While the connection works nothing is changed; when it breaks, the library notices within a few seconds and the next announcement leads to the new address.
  setHost(host) {
    if (!host || this.online) return; this.wrong.delete(host); const moved = host !== this.host; this.host = host;
    if (!this.busy && !this.stopped && (moved || (this.unreached && Date.now() - this.tried > 5000))) { clearTimeout(this.timer); this.#attempt(); } // it has just been switched on: no need to wait for the next turn
  }
  // An address that is announced while another one is being tried comes next. The other sources are asked only when the known addresses do not answer.
  async #where() {
    const tried = new Set(); let rest = null;
    while (!this.stopped) {
      const h = [this.host, this.given, ...(rest || [])].find((x) => x && !tried.has(x) && !(Date.now() - this.wrong.get(x) < 600000));
      if (h) { tried.add(h); if (await this.reach(h, PORT)) return h; } else if (rest) return null; else rest = await this.more().catch(() => []);
    } return null;
  }

  async #attempt() {
    if (this.stopped || this.busy) return;
    this.busy = true; this.tried = Date.now(); const want = this.host, at = await this.#where();
    if (this.stopped) return;
    this.unreached = !at; if (!at) { this.busy = false; return this.host !== want ? this.#attempt() : this.#later(); }
    this.at = at;
    const client = this.make(at, { meters: this.meters, onBlocked: (code) => { this.blocked.push(code); this.emit('blocked', code); } });
    this.client = client;
    client.on('PV', (e) => this.#set(e)); client.on('PS', (e) => this.#set(e)); client.on('PC', (e) => this.#set(e));
    client.on('MS', (groups) => {
      for (const [type, values] of Object.entries(groups)) if (MS_PATH[type]) values.forEach((v, i) => this.#set({ name: `${MS_PATH[type]}/ch${i + 1}/volume`, value: v }));
    });
    client.on('list', ({ name, strings }) => { if (!this.online || !LISTED.test(name) || isPrivate(name)) return; const old = this.flat.get(name); this.flat.set(name, { ...(old || {}), strings, listAt: Date.now() }); this.emit('list', { path: name, strings }); });
    client.on('closed', () => this.#down('the connection broke'));
    const slow = setTimeout(() => { if (!this.online) this.#down('the console did not answer in time'); }, 20000);
    try {
      await client.connect({ clientName: 'AudioSystem read-only', clientDescription: 'Church audio monitor (read-only)', clientIdentifier: '169c221d37afa98c' });
      clearTimeout(slow);
      if (this.client !== client) return retire(client);
      const flat = dropPrivate(flatten(client.dumpState().internal)), who = answered(this.id, flat);
      if (who !== this.id) { this.wrong.set(at, Date.now()); if (this.host === at) this.host = null; this.#down('another console is at this address now'); clearTimeout(this.timer); this.timer = setTimeout(() => this.#attempt(), 200); return void this.emit('other', { id: who, host: at }); }
      this.flat = flat; this.host = at;
      this.online = true; this.busy = false; this.tries = 0; this.since = Date.now();
      this.emit('found', at); this.emit('online');
      if (this.meters) this.#readMeters(client).catch(() => {});
    } catch (e) { clearTimeout(slow); this.#down(String(e?.message || e)); }
  }
  #set({ name, value }) {
    const p = Array.isArray(name) ? name.join('/') : String(name).replace(/\./g, '/');
    if (!this.online || isPrivate(p)) return;
    const old = this.flat.get(p); value = plain(value);
    if (old && old.value === value) return;
    this.flat.set(p, { ...(old || {}), value, ...(LISTED.test(p) && !(Date.now() - (old?.listAt || 0) < 3000) && { strings: undefined }) }); // its old list may not be true any more: better unknown than wrong
    this.emit('change', { path: p, from: old?.value, to: value });
  }
  #down(why) {
    const was = this.online;
    this.online = false; this.busy = false;
    const c = this.client; this.client = null; try { this.meterSocket?.close(); } catch {} this.meterSocket = null;
    retire(c);
    if (was) this.emit('offline', why);
    this.#later();
  }
  #later() { if (this.stopped) return; clearTimeout(this.timer); this.tries++; this.timer = setTimeout(() => this.#attempt(), Math.min(60000, 10000 * this.tries)); }
  // Signal levels. Only with meters allowed. Own parser: the library's one can crash on an unexpected packet.
  async #readMeters(client) {
    const s = this.meterSocket = dgram.createSocket('udp4'); s.on('error', () => {});
    s.on('message', (m, from) => { if (from.address !== this.at) return; const g = parseMeters(m); if (g) { this.levels = g; this.levelsAt = Date.now(); this.emit('levels', g); } });
    await new Promise((r) => s.bind(0, r)); const port = Buffer.alloc(2); port.writeUInt16LE(s.address().port); client._sendPacket('UM', port, 0);
  }
  async stop() { this.stopped = true; clearTimeout(this.timer); try { this.meterSocket?.close(); } catch {} const c = this.client; this.client = null; if (c && this.online) { await Promise.race([c.close().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]); } try { c?.conn?.destroy(); } catch {} this.online = false; }
}

// 'levl' frame: 16-bit values, then descriptors (group, offset, count). Zeros at the end of a group are left out by the console. Returns null for anything that does not add up.
export function parseMeters(m) {
  if (m.length < 21 || m.toString('latin1', 0, 2) !== 'UC' || m.toString('latin1', 6, 8) !== 'MS' || m.toString('latin1', 12, 16) !== 'levl') return null;
  const n = m.readUInt16LE(18), d = 20 + n * 2; if (d >= m.length || d + 1 + m[d] * 6 > m.length) return null;
  const v = Array.from({ length: n }, (_, i) => m.readUInt16LE(20 + i * 2)); const out = {};
  for (let i = 0; i < m[d]; i++) { const o = d + 1 + i * 6; out[m.readUInt16BE(o)] = v.slice(m.readUInt16LE(o + 2), m.readUInt16LE(o + 2) + m.readUInt16LE(o + 4)); }
  return out;
}

// The library tries again by itself every 2 s until it connects. A client that we have given up must not come back.
function retire(client) { try { if (client?.conn) { client.conn.connect = () => client.conn; client.conn.destroy(); } } catch {} }

export function probe(host, port, ms = 2500) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const done = (ok) => { s.destroy(); resolve(ok); };
    s.setTimeout(ms, () => done(false)); s.once('connect', () => done(true)); s.once('error', () => done(false));
  });
}

// Consoles announce themselves by broadcast every ~3 s. We only listen, we send nothing.
// `ear` says since when we listen and when anything at all was heard: silence means that the network does not reach the program.
export function listenForConsoles(onSeen, { port = 47809, again = 30000, own } = {}) {
  const ear = { since: Date.now(), heard: 0, error: null }; let s = null, timer = null, closed = false;
  const open = () => {
    s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    s.on('error', (e) => { ear.error = e.code || String(e.message); try { s.close(); } catch {} if (!closed) timer = setTimeout(open, again); });
    s.on('message', (msg, from) => { ear.heard = Date.now(); ear.error = null; const a = announced(msg); if (a && useful(from.address, own)) onSeen({ ...a, address: from.address }); });
    s.bind(port);
  }; open();
  return Object.assign(() => { closed = true; clearTimeout(timer); try { s.close(); } catch {} }, { ear });
}
// With which consoles other programs on this Mac talk now. It asks macOS, not the network.
export const neighbours = () => new Promise((ok) => execFile('/usr/sbin/taskpolicy', ['-b', '/usr/sbin/netstat', '-an', '-p', 'tcp'], { timeout: 5000, maxBuffer: 8e6 }, (e, out) => ok(talkedTo(out))));
