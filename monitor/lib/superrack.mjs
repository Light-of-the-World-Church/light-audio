// superrack.mjs: read the running SuperRack Performer session from a private COPY. The original is never opened.
// The session also has a password table: it is not read.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path'; import { OURS, portOf } from './topology.mjs';

const LIVE = '/Users/Shared/Waves/SuperRack Performer/Sessions/CurrentSPRKP.dat';

export function readSession(file = LIVE, parts = OURS.parts) {
  if (!fs.existsSync(file)) return null;
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-copy-'));
  try {
    const copy = path.join(dir, 's.dat');
    fs.copyFileSync(file, copy);
    for (const x of ['-wal', '-shm']) if (fs.existsSync(file + x)) fs.copyFileSync(file + x, copy + x);
    const db = new DatabaseSync(copy);
    const q = (s) => db.prepare(s).all();
    const racks = {};
    for (const r of q('select o.obj_index i, sc.name from chainer c join object o on o.id=c.obj_id left join snapshot_chainer sc on sc.chainer_id=c.obj_id and sc.snapshot_id=-1 where o.obj_type=0'))
      if (r.name) racks[r.i] = { rack: r.i + 1, name: r.name, in: [], out: [], plugins: [] };
    for (const r of q('select * from routes')) {
      // cluster 0 = racks, 10 = device inputs, 11 = device outputs. How the channels of the device are divided stands in the topology: at us 0-23 = AVB 1-24, 24-87 = USB 1-64.
      const dev = (n, side) => portOf(n, side, parts);
      if (r.src_cluster_type === 10 && r.dst_cluster_type === 0 && racks[r.dst_cluster_type_index]) racks[r.dst_cluster_type_index].in.push({ ...dev(r.src_channel_index, 'in'), leg: r.dst_channel_index });
      if (r.src_cluster_type === 0 && r.dst_cluster_type === 11 && racks[r.src_cluster_type_index]) racks[r.src_cluster_type_index].out.push({ ...dev(r.dst_channel_index, 'out'), leg: r.src_channel_index });
    }
    for (const p of q('select o.obj_index i, p.plugin_name n, p.disabled d, sp.bypass b from plug p join object o on o.id=p.chainer_id left join snapshot_plugin sp on sp.plug_id=p.id and sp.snapshot_id=-1 where o.obj_type=0 order by p.slot'))
      racks[p.i]?.plugins.push({ name: p.n, off: !!(p.d || p.b) });
    const values = new Map(); // what every plugin is set to, for the diary; not part of the picture that the pages get
    for (const p of q('select p.id i, o.obj_index r, o.obj_type t, p.slot s, p.plugin_name n, p.disabled d, sp.bypass b, pp.preset v from plug p join object o on o.id=p.chainer_id left join snapshot_plugin sp on sp.plug_id=p.id and sp.snapshot_id=-1 left join plugin_preset pp on pp.id=sp.preset_id'))
      if (p.t === 0 && racks[p.r]) values.set(p.i, { rack: racks[p.r].name, slot: p.s, name: p.n, off: !!(p.d || p.b), v: knobs(p.v) });
    const rec = q('select s.name from recalled_snapshot r join snapshot s on s.number=r.number')[0];
    const ms = q('select native_buffer_size b from mixer_settings')[0];
    db.close();
    return Object.defineProperty({ racks: Object.values(racks), snapshot: rec?.name || null, buffer: ms?.b || null, readAt: Date.now() }, 'values', { value: values, enumerable: false });
  } catch (e) { return { error: String(e.message || e), racks: [], readAt: Date.now() }; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
export function sessionStamp(file = LIVE) { try { return Math.max(...['', '-wal'].map((x) => { try { return fs.statSync(file + x).mtimeMs; } catch { return 0; } })); } catch { return 0; } }

// The settings of a plugin: the numbers of its active half (A or B), as SuperRack writes them. Which number is which knob is not known, so only the number of changed ones is said.
// SuperRack saves by itself every 5 minutes, so a change is seen up to 5 minutes later, and two moves of one knob in between are seen as one.
export function knobs(xml) {
  const t = String(xml || ''), on = /<ActiveSetup>(\w+)</.exec(t)?.[1] || 'SETUP_A', part = t.split('<PresetData ').find((x) => x.startsWith(`Setup="${on}"`)) || ''; return (/<Parameters[^>]*>([^<]*)</.exec(part)?.[1] || '').split(/\s+/).filter(Boolean);
}
// Some plugins also save where their picture is turned to, with many digits after the point. That is not a setting.
const set = (x) => { const n = Number(x); return Number.isNaN(n) || Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-3; };
// Returns [{ rack, name, slot, what: 'new' | 'gone' | 'on' | 'off' | 'values', n, list: [[index, from, to]] }].
export function plugChanges(was, is) {
  const out = []; if (!was || !is) return out;
  for (const [id, p] of is) { const o = was.get(id), at = { rack: p.rack, name: p.name, slot: p.slot }; if (!o || o.name !== p.name) { out.push({ ...at, what: 'new', n: 1, list: [] }); continue; } if (o.off !== p.off) out.push({ ...at, what: p.off ? 'off' : 'on', n: 1, list: [] });
    const list = o.v.length === p.v.length ? p.v.map((v, i) => [i, o.v[i], v]).filter(([, a, b]) => a !== b && set(a) && set(b)) : [[-1, `${o.v.length}`, `${p.v.length}`]]; if (list.length) out.push({ ...at, what: 'values', n: list.length, list }); }
  for (const [id, o] of was) if (!is.has(id)) out.push({ rack: o.rack, name: o.name, slot: o.slot, what: 'gone', n: 1, list: [] }); return out;
}
// One line for each rack. when(change) = the time in which that plugin was the open one, from the log of SuperRack (srlog.mjs), or nothing.
export function plugLines(list, when = () => '') {
  const by = new Map(), say = { new: (c) => `${c.name} added`, gone: (c) => `${c.name} removed`, on: (c) => `${c.name} switched on`, off: (c) => `${c.name} switched off`, values: (c) => { const t = when(c); return t ? `${c.name} changed (open ${t})` : `${c.name} changed`; } };
  for (const c of list) by.set(c.rack, [...(by.get(c.rack) || []), say[c.what](c)]); const all = [...by].map(([rack, L]) => `${rack}: ${[...new Set(L)].join(', ')}`); return all.length > 12 ? [`many plugins at once (${all.length} racks)`] : all;
}
