// mac.mjs: what macOS itself says about the audio path. Reads only; every command runs at background priority.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { site, whoSends } from './site.mjs';

const run = (cmd, args, ms = 8000) => new Promise((resolve) => {
  execFile('/usr/sbin/taskpolicy', ['-b', cmd, ...args], { timeout: ms, maxBuffer: 32e6 }, (err, out) => resolve(err && !out ? null : String(out)));
});

export async function avbStreams() {
  const t = await run('/usr/sbin/ioreg', ['-r', '-c', 'IOAVBInputUserSpaceStream', '-l', '-w0']);
  if (t === null) return null;
  const ids = [...t.matchAll(/"Stream ID" = (\d+)/g)].map((m) => BigInt(m[1]).toString(16).padStart(16, '0'));
  const on = [...t.matchAll(/"IsStreaming" = (Yes|No)/g)].map((m) => m[1] === 'Yes');
  return ids.map((id, i) => ({ id, streaming: on[i] === true, ...senderOf(id) })).sort((a, b) => (a.from === b.from ? a.send - b.send : 0));
}
// The number of a stream = the address of the sender (12 digits) and which of its groups of 8 it is, counted from 0. Seen on 2026-12-24.
export function senderOf(id) { const from = whoSends(id.slice(0, 12)); return from ? { from, send: parseInt(id.slice(12), 16) + 1 } : {}; }
// How macOS joins several devices into one (Audio MIDI Setup): SR3, StudioOne Inputs. From its own settings file, read only.
export function joinedOf(settings) {
  return Object.entries(settings || {}).filter(([k, v]) => k.startsWith('MetaDevice.') && Array.isArray(v?.subdevices)).map(([, v]) => ({ name: v.name, clock: v.master || null, parts: v.subdevices.map((p) => ({ name: p.name, uid: p.uid, in: p['channels-in'] || 0, out: p['channels-out'] || 0, drift: !!p.drift })) }));
}
export async function joinedDevices(file = '/Library/Preferences/Audio/com.apple.audio.SystemSettings.plist') { const t = await run('/usr/bin/plutil', ['-convert', 'json', '-o', '-', file]); try { return joinedOf(JSON.parse(t)); } catch { return null; } } // -o - = the text comes here, the file stays as it is
// The kernel counts failed AVB cycles and writes the counter once a second. Quiet = healthy.
export async function avbErrors() {
  const t = await run('/usr/bin/log', ['stream', '--timeout', '2s', '--style', 'compact', '--predicate', 'process == "coreaudiod" AND eventMessage CONTAINS "transport error"'], 9000);
  if (t === null) return null;
  const counts = [...t.matchAll(/count (\d+)\s*$/gm)].map((m) => Number(m[1]));
  return { lines: counts.length, last: counts.at(-1) ?? null };
}
export async function audioDevices() {
  const t = await run('/usr/sbin/system_profiler', ['SPAudioDataType', '-json'], 15000);
  try {
    return JSON.parse(t).SPAudioDataType.flatMap((g) => g._items || []).map((d) => ({ name: d._name, in: d.coreaudio_device_input || 0, out: d.coreaudio_device_output || 0, rate: d.coreaudio_device_srate || 0 }));
  } catch { return null; }
}
export async function processes() {
  const t = await run('/bin/ps', ['-Aceo', '%cpu=,comm=']);
  if (t === null) return null;
  const cpu = (name) => { const m = t.split('\n').map((l) => l.trim().match(/^([\d.,]+)\s+(.*)$/)).filter((x) => x && x[2] === name); return m.length ? Math.round(m.reduce((a, x) => a + Number(x[1].replace(',', '.')), 0)) : null; };
  return { superrack: cpu('SuperRack Performer'), coreaudiod: cpu('coreaudiod'), studioOne: cpu('studioapp') };
}
// One ping a minute: is the crossover switched on? Nothing else is ever sent to it (see library/venu360.md).
export async function answersPing(host) { const t = await run('/sbin/ping', ['-c', '1', '-t', '2', host], 5000); return t === null ? null : / 1 packets received/.test(t); }
// Is Studio One writing? Looks only at file times in the recordings folder; opens and changes nothing there.
export async function filesGrowing(dir) { const t = await run('/usr/bin/find', [dir, '-type', 'f', '-mmin', '-2', '-size', '+1000k'], 20000); return t === null ? null : t.split('\n').filter(Boolean).map((f) => { let born = 0; try { born = fs.statSync(f).birthtimeMs; } catch {} return { name: f.split('/').pop(), born }; }); }
// What macOS reports, not a measurement: input side + output side, without the program's own buffers (each program picks its own, so that comes from the SuperRack session).
export async function reportedDelay(name, bin) { const t = await run(bin, [], 5000); try { const d = JSON.parse(t).find((x) => x.name === name); if (!d?.rate) return null; const side = (s) => s.device + s.safety + s.stream; return { fixed: side(d.in) + side(d.out), rate: d.rate } } catch { return null; } }
export function disk(volume) { try { const s = fs.statfsSync(volume); return { freeGB: Math.round((s.bavail * s.bsize) / 1e9), totalGB: Math.round((s.blocks * s.bsize) / 1e9) }; } catch { return null; } }

export class MacWatch {
  constructor(onUpdate, { crossover, recordings, delayBin, device = null } = {}) { Object.assign(this, { crossover, recordings, delayBin, device }); this.data = {}; this.onUpdate = onUpdate; this.timers = []; }
  start() {
    const every = (sec, fn) => { let busy = false; const tick = async () => { if (busy) return; busy = true; try { await fn(); this.data.at = Date.now(); this.onUpdate(this.data); } catch {} busy = false; }; tick(); this.timers.push(setInterval(tick, sec * 1000)); };
    every(5, async () => { this.data.streams = await avbStreams(); });
    every(20, async () => { this.data.procs = await processes(); });
    every(60, async () => { this.data.avbErrors = await avbErrors(); this.data.disk = disk(site.disk || '/'); });
    every(60, async () => { this.data.devices = await audioDevices(); this.data.aggs = await joinedDevices(); });
    if (this.crossover) every(60, async () => { this.data.crossover = await answersPing(this.crossover); });
    if (this.recordings) every(15, async () => { this.looks = (this.looks ?? -1) + 1; if (this.looks % 4 && !this.eager) return; const files = this.data.procs?.studioOne == null ? [] : await filesGrowing(this.recordings); this.data.writing = files ? files.length : null; if (files) this.data.takes = { at: Date.now(), files }; });
    if (this.delayBin && this.device) every(600, async () => { this.data.delay = await reportedDelay(this.device, this.delayBin); });
    return this;
  }
  stop() { this.timers.forEach(clearInterval); }
}
