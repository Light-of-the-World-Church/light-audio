// tempo.mjs: finds the tempo of the click from the console's own level meter, and compares it with the delay time a person tapped.
// It only listens and calculates. Nothing is sent to a console.
//
// The meter gives about 20 values a second, so one click is known only to about 50 ms. Many clicks in a row give the period to better than 1 ms:
// the errors average out when a straight line is drawn through 20 or more of them.
export const ON = 207; // about -50 dB: below this the click channel is taken as silent
const KEEP = 60000, LONG = 12000, SHORT = 5000;

export class ClickTempo {
  constructor() { this.frames = []; this.onsets = []; this.last = null; this.at = 0; }
  add(v, t = Date.now()) {
    const F = this.frames, before = F.slice(-3).filter((f) => t - f.t < 260), low = before.length ? Math.min(...before.map((f) => f.v)) : v; const top = F.slice(-60).reduce((m, f) => Math.max(m, f.v), 0);
    if (before.length && v >= ON && v >= top * 0.2 && v >= low * 1.6 && v > before.at(-1).v && t - (this.onsets.at(-1) ?? 0) > 130) this.onsets.push(t);
    F.push({ t, v }); this.at = t; while (F[0].t < t - KEEP) F.shift(); while (this.onsets.length && this.onsets[0] < t - KEEP) this.onsets.shift();
  }
  // steady = the tempo is known now; searching = something plays but is not even yet; silent = no click; none = no meter
  read(t = Date.now()) {
    if (!this.at || t - this.at > 3000) return { state: 'none', last: this.last };
    const recent = (w) => this.onsets.filter((x) => x >= t - w); const quiet = t - (this.onsets.at(-1) ?? 0);
    if (quiet > 3000) return { state: 'silent', last: this.last };
    const e = estimate(recent(LONG)) || estimate(recent(SHORT)); if (!e || quiet > e.ms * 4) return { state: 'searching', last: this.last };
    this.last = { ms: e.ms, bpm: 60000 / e.ms, at: t }; return { state: 'steady', ...this.last, spread: e.rms, clicks: e.n, last: this.last };
  }
}

// The longest period on which all the clicks fall. For a click every 400 ms the times also fit 200 ms, but never 800 ms.
export function estimate(on) {
  if (on.length < 8 || on.at(-1) - on[0] < 2400) return null; const t0 = on[0], x = on.map((t) => t - t0), span = x.at(-1); let best = null;
  const even = (T) => { let c = 0, s = 0; for (const t of x) { const p = 2 * Math.PI * t / T; c += Math.cos(p); s += Math.sin(p); } return Math.hypot(c, s) / x.length; };
  for (let T = 1500; T >= 200; T /= 1.0015) { const R = even(T); if (best && R < best.R) break; if (R >= 0.8) best = { T, R }; } // the first peak from the long side
  if (!best) return null; let { T } = best, a = 0, rms = 0, n = 0, slots = 0;
  for (let round = 0; round < 3; round++) { const K = x.map((t) => Math.round((t - a) / T)), m = K.length, mk = K.reduce((p, k) => p + k, 0) / m, mx = x.reduce((p, t) => p + t, 0) / m; let up = 0, dn = 0; K.forEach((k, i) => { up += (k - mk) * (x[i] - mx); dn += (k - mk) ** 2; }); if (!dn) return null; T = up / dn; a = mx - T * mk; rms = Math.sqrt(K.reduce((p, k, i) => p + (x[i] - a - k * T) ** 2, 0) / m); n = m; slots = new Set(K).size; }
  return rms <= 32 && slots / (span / T + 1) >= 0.6 && T >= 195 && T <= 1520 ? { ms: T, rms, n } : null;
}

// The console keeps the delay time as 0..1. Its steps are 1/1998, so the range is about 2 to 2000 ms (worked out on 2026-12-23 from the user's own taps; good to 1-2 ms).
export const tapMs = (v) => 2 + v * 1998;
export const PARTS = [[2, '2 beats'], [1.5, 'a beat and a half'], [1, '1 beat'], [0.75, 'three quarters of a beat'], [0.5, 'half a beat'], [1 / 3, 'a third of a beat'], [0.25, 'a quarter of a beat']];
export function nearest(ms, click) { const [part, name] = PARTS.reduce((a, b) => (Math.abs(Math.log(ms / (b[0] * click))) < Math.abs(Math.log(ms / (a[0] * click))) ? b : a)); const off = ms - part * click; return { part, name, off, pct: (100 * off) / (part * click) }; }

// Each time the delay is tapped on the console, it is put beside the click. If the click starts a little later, it waits up to 90 s for it.
export class TapLog {
  constructor(items = [], wait = 90000) { this.items = items; this.wait = wait; }
  tap(ms, t = Date.now()) { this.items.push({ at: t, ms: Math.round(ms), click: null, open: true }); this.items = this.items.slice(-200); }
  // Returns the taps that have just been decided.
  update(now, t = Date.now()) {
    const done = []; for (const x of this.items) { if (!x.open) continue; if (now.state === 'steady') { x.click = Math.round(now.ms * 10) / 10; const n = nearest(x.ms, now.ms); x.part = n.part; x.name = n.name; x.off = Math.round(n.off); x.pct = Math.round(n.pct * 10) / 10; x.open = false; done.push(x); } else if (t - x.at > this.wait) { x.open = false; done.push(x); } } return done;
  }
}
