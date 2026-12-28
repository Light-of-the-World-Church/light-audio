// wiring.mjs: how everything is patched, as one flat list "socket -> what feeds it".
// Every different patch is kept with date and time, can be marked as "worked", and any two can be compared.
// A draft shows what a change WOULD affect. It is a calculation on a copy: nothing is sent to any device.
import fs from 'node:fs';
import path from 'node:path';
import { traceChannels, SOURCE_NAME } from './sound.mjs';

export function wiringOf({ c32, r24, sr }) {
  const m = {};
  const label = (c) => (c ? `${c.n}${c.name ? ` ${c.name}` : ''}` : '');
  if (r24) { for (const c of r24.channels) m[`24R канал ${c.n}`] = `${SOURCE_NAME[c.src]} ${c[c.src] || 'празно'}`; for (let i = 1; i <= 32; i++) { const v = r24.avbSend[i]; m[`24R → AVB ${i}`] = v >= 1 && v <= 32 ? `канал ${label(r24.channels[v - 1])}` : v ? `микс ${v}` : 'празно'; } }
  if (sr) for (const r of sr.racks) { if (!r.in.length && !r.out.length) continue; const s = (l) => l.map((x) => (x.avb ? `AVB ${x.avb}` : `USB ${x.usb}`)).join(' + ') || 'празно'; m[`Рак ${r.rack} ${r.name} вход`] = s(r.in); m[`Рак ${r.rack} ${r.name} изход`] = s(r.out); }
  if (c32) { for (const c of c32.channels) { m[`32-ката канал ${c.n}`] = `${SOURCE_NAME[c.src]} ${c[c.src] || 'празно'}`; m[`32-ката канал ${c.n} резерв`] = `AVB ${c.avb || 'празно'}`; } for (let i = 1; i <= 32; i++) { const v = c32.avbSend[i]; m[`32-ката → AVB ${i}`] = v >= 1 && v <= 32 ? `канал ${label(c32.channels[v - 1])}` : v ? `микс ${v}` : 'празно'; } }
  return m;
}
export function diffWiring(a, b) { return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).map((k) => ({ what: k, from: a[k] ?? 'няма', to: b[k] ?? 'няма' })); }

export class WiringLog {
  constructor(dir) {
    this.dir = dir; fs.mkdirSync(dir, { recursive: true });
    this.items = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } }).filter(Boolean);
  }
  // Keep a patch only when it differs from the last one and has stayed the same for `settle` ms (a scene recall passes through many states).
  record(map, t, { settle = 0 } = {}) {
    const last = this.items.at(-1); const key = JSON.stringify(map);
    if (last && JSON.stringify(last.map) === key) { this.candidate = null; return null; }
    if (this.candidate?.key !== key) this.candidate = { key, since: +t };
    if (+t - this.candidate.since < settle) return null;
    const pad = (n) => String(n).padStart(2, '0');
    const id = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${pad(t.getHours())}-${pad(t.getMinutes())}-${pad(t.getSeconds())}`;
    if (this.items.some((x) => x.id === id)) return null;
    const item = { id, at: t.toISOString(), changes: last ? diffWiring(last.map, map).length : 0, good: false, note: '', map };
    this.items.push(item); this.#save(item); this.candidate = null; return item;
  }
  #save(item) { fs.writeFileSync(path.join(this.dir, `${item.id}.json`), JSON.stringify(item, null, 1)); }
  get(id) { return this.items.find((x) => x.id === id) || null; }
  mark(id, good, note) { const x = this.get(id); if (!x) return false; x.good = good; if (typeof note === 'string') x.note = note.slice(0, 500); this.#save(x); return true; }
  list() { return this.items.slice(-60).reverse().map(({ map, ...x }) => x); }
}

// changes: [{ at: 'c32'|'rackIn'|'rackOut'|'stage', n, src?, to }]
export function applyDraft({ c32, r24, sr }, changes) {
  if (!c32 || !r24 || !sr) throw new Error('Трябват и двата пулта и SuperRack');
  if (!Array.isArray(changes) || !changes.length || changes.length > 64) throw new Error('Няма промени за проверка');
  const N = structuredClone({ c32, r24, sr }); const int = (v, max) => { const x = Number(v); if (!Number.isInteger(x) || x < 0 || x > max) throw new Error(`Номерът трябва да е от 0 до ${max}`); return x; };
  for (const c of changes) {
    if (c.at === 'c32') { const ch = N.c32.channels[int(c.n, 32) - 1]; if (!ch || !['analog', 'avb', 'usb'].includes(c.src)) throw new Error('Непознат канал или вход'); ch.src = c.src; ch[c.src] = int(c.to, c.src === 'analog' ? 32 : 64); }
    else if (c.at === 'stage') N.r24.avbSend[int(c.n, 64)] = int(c.to, 32);
    else if (c.at === 'rackIn' || c.at === 'rackOut') { const r = N.sr.racks.find((x) => x.rack === Number(c.n)); if (!r) throw new Error('Непознат рак'); const to = int(c.to, c.at === 'rackIn' ? 24 : 64); r[c.at === 'rackIn' ? 'in' : 'out'] = to ? [{ [c.at === 'rackIn' ? 'avb' : 'usb']: to, leg: 0 }] : []; }
    else throw new Error('Непозната промяна');
  }
  const say = (t) => (t.problem ? `няма сигнал: ${t.problem}` : t.src === 'avb' ? `AVB ${t.input}${N.r24.avbSend[t.input] ? '' : ' (празно)'}` : t.stageName ? `${t.stageName} (24R канал ${t.stageCh}, рак ${t.rack})` : `${SOURCE_NAME[t.src]} ${t.input}`);
  const sound = (ctx, t) => (t.src === 'avb' ? (() => { const s = ctx.r24.avbSend[t.input]; return s >= 1 && s <= 32 ? `${ctx.r24.channels[s - 1].name} направо от 24R, без плъгини` : 'няма сигнал: AVB входът е празен'; })() : say(t));
  const before = traceChannels(c32, r24, sr), after = traceChannels(N.c32, N.r24, N.sr);
  const affected = after.map((t, i) => ({ n: t.n, name: t.name, open: t.active, from: sound({ c32, r24 }, before[i]), to: sound(N, t) })).filter((x) => x.from !== x.to);
  return { affected, wires: diffWiring(wiringOf({ c32, r24, sr }), wiringOf(N)), trace: after };
}
