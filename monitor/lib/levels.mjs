// levels.mjs: signal levels, from the console's own meters. Pure functions and one small in-memory tracker. Nothing is written or sent.
//
// Decoded on 2026-12-22 on the 32 (fw 2.8.2), 12 s outside a service, by comparing the stages with the channel settings:
//  - about 20 frames a second; group = strip type * 256 + stage; type 0 = input channels.
//  - zeros at the end of a group are left out (0 of 2242 groups ended in zero), so a missing channel means "nothing", not "unknown".
//  - the value is a linear 16-bit amplitude: +20.9 dB between stage 2 and 3 on a channel with make-up gain at 0.74 of its range.
//  - NOT proven: that 65535 is 0 dBFS. Treat dB as approximate until it is checked with a known tone.
export const STAGES = ['input', 'filter', 'gate', 'dyn1', 'dyn2', 'strip', 'out']; // dyn1/dyn2 = comp and EQ in the order chosen on the channel; out = after the fader
export const db = (v) => (v > 0 ? Math.round(200 * Math.log10(v / 65535)) / 10 : null);
export const SIGNAL = 65; // about -60 dB. Background noise in the empty hall reached 20 (about -70 dB). Provisional.
export const LOUD = 368; // about -45 dB: clearly somebody plays or sings into this input, not only the drums leaking in
const MAIN = 7 * 256 + 5; // probable: last stage of the main mix, left and right
const WINDOW = 5000, STALE = 3000;

export class LevelTracker {
  constructor(count = 32) { this.count = count; this.frames = []; this.at = 0; }
  add(g, t = Date.now()) {
    const row = (s) => { const v = g[s] || []; return Array.from({ length: this.count }, (_, i) => v[i] || 0); };
    this.frames.push({ t, in: row(0), out: row(6), strip: row(5), gate: g[2] ? row(2) : null, main: Math.max(0, ...(g[MAIN] || [])) }); this.at = t;
    while (this.frames.length && this.frames[0].t < t - WINDOW) this.frames.shift();
  }
  fresh(t = Date.now()) { return this.at > 0 && t - this.at < STALE; }
  read(t = Date.now()) {
    if (!this.fresh(t) || !this.frames.length) return null;
    const near = this.frames.filter((f) => f.t >= t - 600), F = near.length ? near : [this.frames.at(-1)]; const peak = (a, k, i) => a.reduce((m, f) => Math.max(m, f[k][i]), 0);
    const full = this.frames.at(-1).t - this.frames[0].t > WINDOW * 0.7; // enough history to judge
    const mains = this.frames.map((f) => f.main);
    return { main: db(Math.max(...F.map((f) => f.main))), mainPlaying: mains.filter((x) => x >= SIGNAL).length / mains.length >= 0.5, mainSilent: Math.max(...mains) < SIGNAL, full, ch: Array.from({ length: this.count }, (_, i) => {
      const loud = this.frames.filter((f) => f.in[i] >= SIGNAL).length / this.frames.length, top = peak(this.frames, 'in', i);
      const strong = this.frames.filter((f) => f.in[i] >= LOUD).length / this.frames.length >= 0.3; return { n: i + 1, strong, in: db(peak(F, 'in', i)), strip: db(peak(F, 'strip', i)), out: db(peak(F, 'out', i)), playing: loud >= 0.5, silent: top < SIGNAL, gated: loud >= 0.5 && this.frames.every((f) => f.gate) && peak(this.frames, 'gate', i) < SIGNAL / 4 && peak(this.frames, 'out', i) < SIGNAL }; }) };
  }
}

// Same microphone, two consoles: what plays on the 24R but is silent when it comes back on the 32 was lost on the way (AVB, Mac, SuperRack, USB).
export function flowOf(trace, L32, L24) {
  if (!L32?.full || !L24?.full) return null;
  const pairs = trace.filter((t) => t.stageCh && t.src === 'usb').map((t) => ({ n: t.n, name: t.name || String(t.n), a: L24.ch[t.stageCh - 1], b: L32.ch[t.n - 1] })).filter((p) => p.a && p.b);
  const playing = pairs.filter((p) => p.a.playing && p.a.strong); // weak sound is often stage noise that a gate in SuperRack rightly closes
  return { mainLost: L32.mainPlaying && L24.mainSilent, checked: playing.length, lost: playing.filter((p) => p.b.silent).map((p) => ({ n: p.n, name: p.name })), through: playing.filter((p) => !p.b.silent).length };
}

// One channel that goes quiet is usually a gate or a pause. It is reported only after 20 s without a break. All channels at once: after 4 s.
// Learned on 2026-12-23 at the sound check: four false alerts of 4 to 10 s (Jordan, Dimcho, Sonia K, DRMS H).
export class LossWatch {
  constructor(one = 20000, all = 4000) { this.one = one; this.all = all; this.since = new Map(); this.allSince = 0; this.mainSince = 0; }
  update(f, t = Date.now()) {
    if (!f) { this.since.clear(); this.allSince = this.mainSince = 0; return null; }
    const now = new Set(f.lost.map((x) => x.n)); for (const n of this.since.keys()) if (!now.has(n)) this.since.delete(n); for (const n of now) if (!this.since.has(n)) this.since.set(n, t);
    this.allSince = f.checked >= 3 && f.through === 0 ? this.allSince || t : 0; this.mainSince = f.mainLost ? this.mainSince || t : 0;
    const everything = this.allSince && t - this.allSince >= this.all; return { ...f, lost: f.lost.filter((x) => everything || t - this.since.get(x.n) >= this.one), mainLost: !!this.mainSince && t - this.mainSince >= this.one };
  }
}

// The groups through which a channel of the 32 reaches the Main.
export function groupsOf(c32, n) { const c = c32.channels[n - 1]; return [...(c.aux || []).map((i) => c32.aux?.find((g) => g.n === i)).filter((g) => g?.group && !/^Ax \d+$/.test(g.name || '')), ...(c.subs || []).map((i) => c32.sub?.find((g) => g.n === i))].filter((g) => g?.toMain); }

// Somebody speaks into a closed microphone, or the band plays while its group is on mute. Judged only while both consoles send levels; nothing is changed, it is only said.
// voices: a strong signal on the 24R, the channel on the 32 is closed, and the Main is quiet (else it is a spare microphone near the band). bands: two or more members of a muted group play.
export class MutedWatch {
  constructor(voice = 4000, band = 10000, pause = 8000, hold = 30000) { Object.assign(this, { voice, band, pause, hold }); this.since = new Map(); this.shut = new Map(); }
  update({ trace, c32, L32, L24 }, t = Date.now()) {
    if (!c32 || !L32?.full || !L24?.full) { this.since.clear(); this.shut.clear(); return null; }
    const on = new Set(), held = (k, ms) => { on.add(k); if (!this.since.has(k)) this.since.set(k, t); return t - this.since.get(k) >= ms; }, plays = (x) => { const a = x.stageCh && L24.ch[x.stageCh - 1]; return !!(a?.playing && a.strong); };
    const quiet = L32.main === null || L32.main < -45, voices = [], bands = [];
    for (const x of trace.filter(plays)) { const why = x.mute ? 'the channel is muted' : !(x.fader > 0) ? 'the fader is down' : ''; if (why && quiet && held(`v${x.n}`, this.voice)) voices.push({ n: x.n, name: x.name || String(x.n), why }); }
    const muted = new Map(); for (const x of trace.filter((y) => !y.mute && y.fader > 0 && plays(y))) { const g = groupsOf(c32, x.n), c = c32.channels[x.n - 1]; if (g.length && !c.toMain && g.every((z) => z.mute)) muted.set(g[0].name, [...(muted.get(g[0].name) || []), x.name]); }
    // On 2026-12-30 this warning went on and off six times in five minutes, because a drummer stops between the hits, and people restarted everything else. So it now stays for a while.
    for (const [name, who] of muted) if (who.length >= 2 || quiet) { const w = this.shut.get(name) || { since: t, who: new Set() }; w.last = t; w.quiet = quiet; for (const x of who) w.who.add(x); this.shut.set(name, w); }
    for (const [name, w] of this.shut) { w.told ||= w.last - w.since >= this.band; const open = ![...(c32.aux || []), ...(c32.sub || [])].some((g) => g.name === name && g.mute); if (open || t - w.last > (w.told ? this.hold : this.pause)) this.shut.delete(name); else if (w.told) bands.push({ name, who: [...w.who], quiet: w.quiet && quiet }); }
    for (const k of this.since.keys()) if (!on.has(k)) this.since.delete(k); return { voices, bands };
  }
}

// Left and right of one instrument should be about equal over a minute. On 2026-12-23 the piano drifted up to 2.9 dB in a minute by itself, so 5 dB is reported and below 3 dB it is over.
export class StereoWatch {
  constructor(far = 5, back = 3) { this.far = far; this.back = back; this.d = new Map(); this.told = new Set(); }
  update(pairs, L24, t = Date.now()) {
    const out = []; for (const p of pairs) { const a = L24?.ch[p.l - 1], b = L24?.ch[p.r - 1], v = this.d.get(p.id) || []; this.d.set(p.id, v); while (v.length && v[0][0] < t - 60000) v.shift();
      if (a?.playing && b?.playing && a.in > -45 && b.in > -45) v.push([t, a.in - b.in]); if (v.length < 15) { if (!v.length) this.told.delete(p.id); if (!this.told.has(p.id)) continue; }
      const s = v.map((x) => x[1]).sort((x, y) => x - y), m = s[s.length >> 1]; if (Math.abs(m) >= this.far) this.told.add(p.id); else if (Math.abs(m) < this.back) this.told.delete(p.id); if (this.told.has(p.id)) out.push({ ...p, off: Math.round(m) }); } return out;
  }
}
export function stereoPairs(r24, sr) { const out = []; for (const r of (!sr?.error && sr?.racks) || []) { const ch = r.in.filter((x) => x.avb).map((x) => r24?.avbSend[x.avb]).filter((n) => n >= 1 && n <= 32); if (r.in.length === 2 && ch.length === 2 && ch[0] !== ch[1]) out.push({ id: `rack${r.rack}`, name: r24.channels[ch[0] - 1]?.name || r.name, l: ch[0], r: ch[1] }); } return out; }
