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
    const rec = q('select s.name from recalled_snapshot r join snapshot s on s.number=r.number')[0];
    const ms = q('select native_buffer_size b from mixer_settings')[0];
    db.close();
    return { racks: Object.values(racks), snapshot: rec?.name || null, buffer: ms?.b || null, readAt: Date.now() };
  } catch (e) { return { error: String(e.message || e), racks: [], readAt: Date.now() }; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
export function sessionStamp(file = LIVE) { try { return Math.max(...['', '-wal'].map((x) => { try { return fs.statSync(file + x).mtimeMs; } catch { return 0; } })); } catch { return 0; } }
