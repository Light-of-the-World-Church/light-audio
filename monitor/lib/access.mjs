// access.mjs: who may open the monitor from another device. A 6-digit code, made only on this Mac, works once and for 10 minutes.
// The device then keeps a random key; here only its hash is stored, outside Dropbox. Plain http: good enough for looking, NOT for control.
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
export const ROLES = { view: 'volunteer', music: 'musician', team: 'technician' };
const plainIp = (a) => String(a || '').replace(/^::ffff:/, '');
export const isLoopback = (a) => ['127.0.0.1', '::1'].includes(plainIp(a));
// The church network: a private address on a real network port. The AVB network (169.254.x.x) and VPN tunnels are left out on purpose.
export function lanAddresses(ifs = os.networkInterfaces()) { return Object.entries(ifs).filter(([n]) => /^en\d+$/.test(n)).flatMap(([, a]) => a).filter((a) => a.family === 'IPv4' && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map((a) => ({ address: a.address, netmask: a.netmask })); }
const num = (ip) => ip.split('.').reduce((a, x) => a * 256 + Number(x), 0) >>> 0;
export const sameNet = (ip, lan) => /^\d+(\.\d+){3}$/.test(ip) && ((num(ip) & num(lan.netmask)) >>> 0) === ((num(lan.address) & num(lan.netmask)) >>> 0);
export class Access {
  constructor(file, now = Date.now) { this.file = file; this.now = now; this.code = null; this.wrong = 0; this.until = 0; try { this.devices = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.devices = []; } }
  #save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file, JSON.stringify(this.devices, null, 1), { mode: 0o600 }); }
  key(req) { return /(?:^|;\s*)nb=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie || '')?.[1] || null; }
  who(req) {
    if (isLoopback(req.socket.remoteAddress)) return { role: 'owner', name: 'this Mac' };
    const t = this.key(req); const d = t && this.devices.find((x) => x.key === hash(t)); if (!d) return null;
    if (this.now() - (d.seen || 0) > 3600000) { d.seen = this.now(); this.#save(); } return { role: d.role, name: d.name, id: d.id };
  }
  newCode(role) { if (!ROLES[role]) return null; this.code = { code: String(crypto.randomInt(0, 1e6)).padStart(6, '0'), role, until: this.now() + 600000 }; this.wrong = 0; return { ...this.code }; }
  pair(code, name) {
    if (this.now() < this.until) return { error: 'Too many tries. Wait a minute.' };
    const c = this.code; const good = c && this.now() < c.until && crypto.timingSafeEqual(Buffer.from(hash(String(code))), Buffer.from(hash(c.code)));
    if (!good) { if (++this.wrong >= 5) { this.code = null; this.wrong = 0; this.until = this.now() + 60000; } return { error: 'The code is wrong or has run out. Ask the person at the Mac for a new one.' }; }
    this.code = null; const key = crypto.randomBytes(32).toString('base64url'); const d = { id: crypto.randomBytes(6).toString('hex'), name: String(name || '').trim().slice(0, 40) || 'no name', role: c.role, key: hash(key), added: this.now(), seen: this.now() };
    this.devices.push(d); this.#save(); return { key, device: d };
  }
  list() { return this.devices.map(({ id, name, role, added, seen }) => ({ id, name, role, added, seen })); }
  revoke(id) { const n = this.devices.length; this.devices = this.devices.filter((d) => d.id !== id); if (this.devices.length !== n) this.#save(); return this.devices.length !== n; }
}
