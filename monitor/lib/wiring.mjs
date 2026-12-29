// wiring.mjs: how everything is patched, as one flat list "socket -> what feeds it".
// Every different patch is kept with date and time, can be marked as "worked", and any two can be compared.
// ONE list (wiresOf) serves the question "was it us?" (known.mjs), the history and “Before”. wiringOf is the shorter list from before 28.12.2026: the old files hold only it.
// The draft lives in whatif.mjs; applyDraft below is the old small one, kept while the old look can still be opened.
import { saveJson } from './disk.mjs';
import fs from 'node:fs';
import path from 'node:path'; import zlib from 'node:zlib';
import { traceChannels, SOURCE_NAME } from './sound.mjs';

export const LABEL = { r24: '24R', c32: 'SL32', sr: 'SuperRack', song: 'Studio One' };
export const placeOf = (id, m) => (id === 'sr' ? m.snapshot || '' : id === 'song' ? m.name || '' : [m.project, m.scene].filter(Boolean).join(' / '));

// All connections of one device as a flat list. Faders, mutes and tone are not here: they are supposed to move.
export function wiresOf(id, m) {
  const w = {}, num = (v) => v || 'empty', sent = (v) => (!v ? 'empty' : v <= 32 ? `channel ${v}` : `mix ${v}`), port = (l) => l.map((x) => (x.avb ? `AVB ${x.avb}` : x.usb ? `USB ${x.usb}` : `iMac ${x.mac}`)).join(' + ') || 'empty';
  if (id === 'sr') { for (const r of m.racks) { w[`rack${r.rack}:name`] = r.name; w[`rack${r.rack}:in`] = port(r.in); w[`rack${r.rack}:out`] = port(r.out); } return w; }
  if (id === 'song') { for (const [k, list] of [['in', m.ins], ['out', m.outs]]) for (const x of list) { let key = `${k}:${x.name}`; while (key in w) key += ' (one more)'; w[key] = port(x.ports); } return w; }
  for (const c of m.channels) { const k = `ch${c.n}`; w[`${k}:in`] = `${SOURCE_NAME[c.src]} ${num(c[c.src])}`; w[`${k}:send`] = `${c.send === 'analog' ? 'its analog input' : 'the sound that plays'}${c.postDsp ? ', processed' : ''}`; w[`${k}:name`] = c.name || 'no name'; if (id === 'c32' && c.src !== 'avb') w[`${k}:spare`] = `AVB ${num(c.avb)}`; }
  for (const [i, v] of Object.entries(m.avbSend)) w[`avb${i}`] = sent(v); if (id === 'c32') for (const [i, v] of Object.entries(m.usbSend || {})) w[`usb${i}`] = sent(v);
  for (const r of m.returns || []) w[`ret${r.n}:in`] = `${SOURCE_NAME[r.src]}${r.src === 'usb' ? ` ${num(r.usb)}` : r.src === 'avb' ? ` ${num(r.avb)}` : ''}`;
  if (m.main) { w['main:in'] = m.main.external ? `AVB ${m.main.avbIn.join('/')}` : 'its own mix'; w['main:send'] = m.main.postDsp ? 'after the fader' : 'before the fader, the mute and the limiter'; }
  return w;
}
const ROW = { ch: { c32: 'c32', r24: 'r24' }, avb: { r24: 'avb' }, ret: { c32: 'ret' }, rack: { sr: 'sr' }, main: { c32: 'm32', r24: 'm24' } };
function said(id, key, m) { // what it is called for a person, and which row of the picture it belongs to
  const [, kind, n = '', what = ''] = /^(ch|avb|usb|ret|rack|main|in|out)(\d*):?(.*)$/s.exec(key), row = kind === 'in' || kind === 'out' ? (() => { const x = (kind === 'in' ? m.ins : m.outs).find((y) => y.name === what); return x && `s1${kind[0]}-${x.n}`; })() : ROW[kind]?.[id] && `${ROW[kind][id]}-${n || 1}`;
  const name = kind === 'ch' ? m.channels[n - 1]?.name : kind === 'rack' ? m.racks.find((r) => r.rack === +n)?.name : '', who = `${{ ch: 'channel', rack: /*=word*/'rack' }[kind] || ''} ${n}${name && what !== 'name' ? ` “${name}”` : ''}`.trim();
  const text = kind === 'avb' ? `AVB ${n} from ${LABEL[id]}` : kind === 'usb' ? `USB ${n} to the Mac` : kind === 'in' ? `input “${what}”` : kind === 'out' ? `output “${what}”` : kind === 'main' ? (what === 'in' ? 'Main takes' : 'Main sends to the network') : kind === 'ret' ? `${m.returns.find((r) => r.n === +n)?.name || `stereo input ${n}`}, input` : `${who}, ${{ in: 'input', out: 'output', name: /*=word*/'name', spare: 'backup', send: 'sends to the network' }[what]}`;
  return { what: text, row };
}
const risky = (key) => /^main:|^ch\d+:send$/.test(key); // these can stop a microphone or take the Main out of our hands, while the channel looks untouched
export const differ = (id, was, is, m) => [...new Set([...Object.keys(was), ...Object.keys(is)])].filter((k) => was[k] !== is[k] && !(k.endsWith(':spare') && (!(k in was) || !(k in is)))).map((k) => ({ key: k, ...said(id, k, m), from: was[k] ?? 'missing', to: is[k] ?? 'missing', ...(risky(k) && { risky: true }) })).sort((a, b) => !!b.risky - !!a.risky);

// Everything at once, device by device. A device that was never seen is simply not there.
export const allWires = (seen) => Object.fromEntries(Object.keys(LABEL).filter((id) => seen[id] && !seen[id].error).map((id) => [id, wiresOf(id, seen[id])]));
// Two such lists, told for a person. model = where the names and the rows of the picture are taken from (the state of today).
export const differAll = (was, is, model) => Object.keys(LABEL).filter((id) => was[id] && is[id] && model[id]).flatMap((id) => differ(id, was[id], is[id], model[id]).map((x) => ({ dev: id, ...x })));

export function wiringOf({ c32, r24, sr }) {
  const m = {};
  const label = (c) => (c ? `${c.n}${c.name ? ` ${c.name}` : ''}` : '');
  if (r24) { for (const c of r24.channels) m[`24R channel ${c.n}`] = `${SOURCE_NAME[c.src]} ${c[c.src] || 'empty'}`; for (let i = 1; i <= 32; i++) { const v = r24.avbSend[i]; m[`24R → AVB ${i}`] = v >= 1 && v <= 32 ? `channel ${label(r24.channels[v - 1])}` : v ? `mix ${v}` : 'empty'; } }
  if (sr) for (const r of sr.racks) { if (!r.in.length && !r.out.length) continue; const s = (l) => l.map((x) => (x.avb ? `AVB ${x.avb}` : `USB ${x.usb}`)).join(' + ') || 'empty'; m[`Rack ${r.rack} ${r.name} input`] = s(r.in); m[`Rack ${r.rack} ${r.name} output`] = s(r.out); }
  if (c32) { for (const c of c32.channels) { m[`SL32 channel ${c.n}`] = `${SOURCE_NAME[c.src]} ${c[c.src] || 'empty'}`; m[`SL32 channel ${c.n} backup`] = `AVB ${c.avb || 'empty'}`; } for (let i = 1; i <= 32; i++) { const v = c32.avbSend[i]; m[`SL32 → AVB ${i}`] = v >= 1 && v <= 32 ? `channel ${label(c32.channels[v - 1])}` : v ? `mix ${v}` : 'empty'; } }
  return m;
}
export function diffWiring(a, b) { return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).map((k) => ({ what: k, from: bare(a[k]), to: bare(b[k]) })); }
const bare = (v) => String(v ?? 'missing').replace(/^undefined /, ''); // a channel without a source in an old record

export class WiringLog {
  constructor(dir) {
    this.dir = dir; fs.mkdirSync(dir, { recursive: true });
    this.items = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } }).filter(Boolean);
  }
  // Keep a patch only when it differs from the last one and has stayed the same for `settle` ms (a scene recall passes through many states).
  // seen = the whole state, so that the picture of that day can be drawn again (“Before”). It goes beside the list, packed.
  record(map, t, { settle = 0, seen = null } = {}) {
    const last = this.items.at(-1), full = seen && allWires(seen), blind = full && last?.full && Object.keys({ ...full, ...last.full }).filter((k) => !full[k] !== !last.full[k]), known = () => !full || !last.full || Object.keys(full).every((k) => !last.full[k] || JSON.stringify(last.full[k]) === JSON.stringify(full[k])), key = JSON.stringify([map, full]);
    if (last && JSON.stringify(last.map) === JSON.stringify(map) && known()) { if (full && (!last.full || blind.some((k) => full[k]))) this.fill(last, { ...last.full, ...full }, seen); this.candidate = null; return null; } // the same arrangement: what was not seen then is added to it, a new line is not made
    if (this.candidate?.key !== key) this.candidate = { key, since: +t };
    if (+t - this.candidate.since < settle) return null;
    const pad = (n) => String(n).padStart(2, '0');
    const id = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${pad(t.getHours())}-${pad(t.getMinutes())}-${pad(t.getSeconds())}`;
    if (this.items.some((x) => x.id === id)) return null;
    const changes = !last ? 0 : full && last.full ? differAll(last.full, full, seen).length : diffWiring(last.map, map).length;
    const item = { id, at: t.toISOString(), changes, good: false, note: '', ...(!last && { first: true }), map, ...(full && { full, places: Object.fromEntries(Object.keys(full).map((k) => [k, placeOf(k, seen[k])])) }) };
    if (full) try { fs.writeFileSync(path.join(this.dir, `${id}.seen.gz`), zlib.gzipSync(JSON.stringify(seen))); } catch {}
    this.items.push(item); this.#save(item); this.candidate = null; return item;
  }
  // The song came to be known later, or the record is from before the whole state was kept.
  fill(item, full, seen) { item.full = full; item.places = Object.fromEntries(Object.keys(full).filter((k) => seen[k]).map((k) => [k, placeOf(k, seen[k])])); try { const f = path.join(this.dir, `${item.id}.seen.gz`), was = this.seen(item.id); fs.writeFileSync(f, zlib.gzipSync(JSON.stringify({ ...was, ...seen }))); } catch {} this.#save(item); }
  seen(id) { if (!this.get(id)) return null; try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(this.dir, `${id}.seen.gz`))).toString('utf8')); } catch { return null; } }
  #save(item) { return saveJson(path.join(this.dir, `${item.id}.json`), item); }
  get(id) { return this.items.find((x) => x.id === id) || null; }
  mark(id, good, note) { const x = this.get(id); if (!x) return false; x.good = good; if (typeof note === 'string') x.note = note.slice(0, 500); this.#save(x); return true; }
  list() { return this.items.slice(-60).reverse().map(({ map, full, ...x }) => ({ ...x, whole: !!full })); }
}

// changes: [{ at: 'c32'|'rackIn'|'rackOut'|'stage', n, src?, to }]
export function applyDraft({ c32, r24, sr }, changes) {
  if (!c32 || !r24 || !sr) throw new Error('Both consoles and SuperRack are needed');
  if (!Array.isArray(changes) || !changes.length || changes.length > 64) throw new Error('There are no changes to check');
  const N = structuredClone({ c32, r24, sr }); const int = (v, max) => { const x = Number(v); if (!Number.isInteger(x) || x < 0 || x > max) throw new Error(`The number has to be from 0 to ${max}`); return x; };
  for (const c of changes) {
    if (c.at === 'c32') { const ch = N.c32.channels[int(c.n, 32) - 1]; if (!ch || !['analog', 'avb', 'usb'].includes(c.src)) throw new Error('Unknown channel or input'); ch.src = c.src; ch[c.src] = int(c.to, c.src === 'analog' ? 32 : 64); }
    else if (c.at === 'stage') N.r24.avbSend[int(c.n, 64)] = int(c.to, 32);
    else if (c.at === 'rackIn' || c.at === 'rackOut') { const r = N.sr.racks.find((x) => x.rack === Number(c.n)); if (!r) throw new Error('Unknown rack'); const to = int(c.to, c.at === 'rackIn' ? 24 : 64); r[c.at === 'rackIn' ? 'in' : 'out'] = to ? [{ [c.at === 'rackIn' ? 'avb' : 'usb']: to, leg: 0 }] : []; }
    else throw new Error('Unknown change');
  }
  const say = (t) => (t.problem ? `no signal: ${t.problem}` : t.src === 'avb' ? `AVB ${t.input}${N.r24.avbSend[t.input] ? '' : ' (empty)'}` : t.stageName ? `${t.stageName} (24R channel ${t.stageCh}, rack ${t.rack})` : `${SOURCE_NAME[t.src]} ${t.input}`);
  const sound = (ctx, t) => (t.src === 'avb' ? (() => { const s = ctx.r24.avbSend[t.input]; return s >= 1 && s <= 32 ? `${ctx.r24.channels[s - 1].name} directly from the 24R, without plugins` : 'no signal: the AVB input is empty'; })() : say(t));
  const before = traceChannels(c32, r24, sr), after = traceChannels(N.c32, N.r24, N.sr);
  const affected = after.map((t, i) => ({ n: t.n, name: t.name, open: t.active, from: sound({ c32, r24 }, before[i]), to: sound(N, t) })).filter((x) => x.from !== x.to);
  return { affected, wires: diffWiring(wiringOf({ c32, r24, sr }), wiringOf(N)), trace: after };
}
