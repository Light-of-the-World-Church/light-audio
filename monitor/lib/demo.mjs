// demo.mjs: an invented church for --demo: two consoles, a Mac, SuperRack and Studio One, so that anybody can look at the program without a single device.
// Nothing here opens a connection or reads anything of the computer it runs on. All names are invented.
import { EventEmitter } from 'node:events'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { ConsoleLink as Pretended, listenForConsoles, neighbours, modelOf } from './pretend.mjs'; import { roomOf } from './daw.mjs';
const CASE = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../replay/incident-2026-12-22.json'), 'utf8')), BPM = 72;
export { listenForConsoles, neighbours };
export class ConsoleLink extends Pretended { constructor(o) { super(o); this.bpm = BPM; } }
export class MacWatch {
  constructor(onUpdate) { this.onUpdate = onUpdate; this.data = { ...CASE.frames.at(-1).mac, streams: [0, 1, 2].map((i) => ({ id: `demo-${i}`, streaming: true, from: 'r24', send: i + 1 })), delay: { fixed: 236, rate: 48000 }, writing: 24,
    aggs: [{ name: 'SR3', clock: 'AVB', parts: [{ name: 'Audio iMac:Ethernet', uid: 'AAA:demo', in: 24, out: 24, drift: false }, { name: 'StudioLive 32', uid: 'AppleUSBAudioEngine:PreSonus:StudioLive 32:demo:1,2', in: 64, out: 64, drift: true }] }] }; }
  // play-mac.json in the --data folder: { "superrack": false, "usb": false, "streams": 0 } = not running, no cable, nothing from the 24R
  play() { const d = process.argv.includes('--data') && process.argv[process.argv.indexOf('--data') + 1]; let p; try { p = JSON.parse(fs.readFileSync(path.join(d, 'play-mac.json'), 'utf8')); } catch { return this.data; } const D = this.data; return { ...D, ...(p.superrack === false && { procs: { ...D.procs, superrack: null } }), ...(p.usb === false && { devices: D.devices.filter((x) => x.name !== 'StudioLive 32') }), ...(p.streams !== undefined && { streams: D.streams.slice(0, p.streams) }) }; }
  start() { const go = () => { this.data.at = Date.now(); this.onUpdate(this.play()); }; setTimeout(go, 100); this.timer = setInterval(go, 2000); return this; }
  stop() { clearInterval(this.timer); }
}
export const readSession = () => ({ snapshot: 'Service', buffer: 128, ...CASE.superrack }), sessionStamp = () => 1;
// A song with one raw track for each channel that the 24R sends to the Mac.
export class StudioWatch {
  constructor(onChange) { this.onChange = onChange; }
  start() { const r = modelOf('r24'), ins = Array.from({ length: 24 }, (_, i) => ({ n: i + 1, name: `${r.channels[(r.avbSend[i + 1] || 0) - 1]?.name || `Ch. ${i + 1}`} AVB`, tracks: 0, ports: [{ leg: 'M', avb: i + 1 }] }));
    this.song = { name: 'Demo service', savedAt: Date.now() - 3600000, songs: [{ name: 'Demo service', dir: 'Demo service', at: Date.now() - 3600000, on: true }], ins, outs: [{ n: 1, name: 'Main', tracks: 24, ports: [{ leg: 'L', usb: 37 }, { leg: 'R', usb: 38 }] }], tracks: ins.map((x) => ({ n: x.n, name: x.name, in: x.n, out: 1, armed: true })) }; this.onChange(this.song); return this; }
  choose() { return false; }
  stop() {}
}
export class DawLink extends EventEmitter {
  start() { this.timer = setTimeout(() => this.emit('state', { song: 'Demo service', recording: true, playing: false, loop: false, tracks: 24, armed: 24, silent: [], idle: [], twice: [], room: roomOf('5:07 hours'), diskAlert: false }), 1500); return this; }
  refresh() { return false; }
  stop() { clearTimeout(this.timer); }
}
