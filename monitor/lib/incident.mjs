// incident.mjs: what happened while there was trouble, put together from what the program has written: the levels, the changes and the diary.
// It answers one question for every moment: how far did the sound come? For a person, for Claude or for anybody else who looks for the cause later.
// It reads its own files only. The page that it writes stays in monitor-data/incidents.
import fs from 'node:fs'; import path from 'node:path';
import { unpack, dayText } from './blackbox.mjs'; import { groupsOf } from './levels.mjs';

const STEP = 4000, PLAYS = -42, COMES = -60, HEARD = -45; // dB: it plays on the stage, it has come to the SL32, it is heard in Main
export const SAY = {
  ok: 'the sound reaches Main', quiet: 'nobody plays', blind: 'I see neither console', no24: 'I do not see the 24R', no32: 'I do not see the SL32',
  mac: 'it plays on the 24R, but does not reach the SL32: it stops on the way through the Mac', desk: 'it reaches the SL32, but not Main: a fader or a mute of a channel', out: 'Main of the SL32 plays, but the 24R does not let it out',
};
export const sayOf = (k) => (k.startsWith('group|') ? `it reaches the SL32 and stops at the group “${k.slice(6)}”, which is muted` : SAY[k]);

// Which groups were muted at that time: the last known state, with the later changes taken back.
export function mutesAt(c32, changes) {
  const L = changes.filter((x) => x.c === 'c32' && /^(aux|sub)\/ch\d+\/mute$/.test(x.p)).sort((a, b) => a.t - b.t);
  return (g, t) => { const kind = c32.sub?.includes(g) ? 'sub' : 'aux', x = L.find((y) => y.t > t && y.p === `${kind}/ch${g.n}/mute`); return x ? !!x.from : !!g.mute; };
}

// rows: the lines of the black box. trace: how the channels are connected (lib/sound.mjs). Returns the phases: [{ from, to, k, who }].
export function phasesOf({ rows, trace, c32, changes = [] }) {
  const pairs = trace.filter((x) => x.stageCh && x.src === 'usb'), muted = mutesAt(c32, changes), steps = new Map(), out = [];
  for (const r of rows) { const at = Math.floor(r.t / STEP) * STEP, s = steps.get(at) || steps.set(at, { a: new Map(), b: new Map(), m: null, r: null, r24: false, c32: false }).get(at); if (r.a !== undefined) s.r24 = true; if (r.b !== undefined) s.c32 = true;
    const top = (M, k, v) => { if (v !== null && !(M.get(k) >= v)) M.set(k, v); }; for (const p of pairs) { top(s.a, p.n, unpack(r.a || '', p.stageCh - 1)); top(s.b, p.n, unpack(r.b || '', p.n - 1)); } for (const k of ['m', 'r']) { const v = unpack(r[k] || '', 0); if (v !== null && (s[k] === null || v > s[k])) s[k] = v; } }
  for (const [at, s] of [...steps].sort((a, b) => a[0] - b[0])) {
    const who = pairs.filter((p) => s.a.get(p.n) > PLAYS), come = who.filter((p) => s.b.get(p.n) > COMES); let k = 'ok'; const heard = s.m !== null && s.m > HEARD;
    if (!s.r24 && !s.c32) k = 'blind'; else if (!s.r24) k = 'no24'; else if (!s.c32) k = 'no32'; else if (!who.length) k = heard ? 'ok' : 'quiet'; else if (!come.length) k = 'mac';
    else if (heard) k = s.r === null || s.r > HEARD - 20 ? 'ok' : 'out';
    else { const G = come.map((p) => (c32.channels[p.n - 1]?.toMain ? [] : groupsOf(c32, p.n))), shut = G.every((g) => g.length && g.every((x) => muted(x, at))); k = shut ? `group|${G[0][0].name}` : 'desk'; }
    const last = out.at(-1); if (last && last.k === k && at - last.to <= 30000) { last.to = at + STEP; for (const p of who) last.who.add(p.name); } else out.push({ from: at, to: at + STEP, k, who: new Set(who.map((p) => p.name)) });
  }
  return smooth(out).map((p) => ({ ...p, who: [...p.who] }));
}
// A drummer pauses between two hits, and the levels of one console sometimes come a moment later: such short gaps do not cut a phase in two.
function smooth(L) {
  const calm = (p) => /^(quiet|no24|no32|blind)$/.test(p.k), out = [];
  for (let i = 0; i < L.length; i++) { const p = L[i], was = out.at(-1), next = L[i + 1]; if (was && next && next.k === was.k && p.to - p.from <= 4000) { was.to = p.to; continue; } if (was && calm(p) && p.to - p.from <= 12000 && next && (next.k === was.k || !calm(next))) { was.to = p.to; continue; } if (was && was.k === p.k && p.from - was.to <= 30000) { was.to = p.to; for (const w of p.who) was.who.add(w); continue; } out.push({ ...p }); }
  return out;
}
export const bad = (k) => /^(mac|desk|out|group\|)/.test(k);

const hms = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
const lines = (f) => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean); } catch { return []; } };
// Everything for the time from..to. dirs: { levels, raw, diary }. day: '2026-12-30'.
export function gather({ dirs, day, from, to, trace, c32 }) {
  const parse = (l) => { try { return JSON.parse(l); } catch { return null; } }, inside = (x) => x && x.t >= from && x.t <= to;
  const rows = dayText(dirs.levels, day).split('\n').filter(Boolean).map(parse).filter((x) => inside(x) && !x.names), all = lines(path.join(dirs.raw, `${day}.jsonl`)).map(parse).filter((x) => x && x.t >= from), a = hms(from), b = hms(to);
  const diary = lines(path.join(dirs.diary, `${day}.md`)).filter((l) => { const h = /^- \*\*(\d\d:\d\d:\d\d)\*\*/.exec(l)?.[1]; return h && h >= a && h <= b; });
  return { from, to, phases: trace && c32 ? phasesOf({ rows, trace, c32, changes: all }) : [], diary, moves: all.filter(inside).length };
}
export function page(g, { missing = [] } = {}) {
  const L = [`# Trouble, ${new Date(g.from).toLocaleDateString('sv')}, ${hms(g.from)}–${hms(g.to)}`, '', 'Written by the program from the levels, the changes and the diary. What it says about the cause is only where the sound stopped, not who or what stopped it.', '', '## How far the sound came', ''];
  for (const p of g.phases) L.push(`- **${hms(p.from)}–${hms(p.to)}** ${sayOf(p.k)}${p.who.length && p.k !== 'quiet' ? ` (${p.who.slice(0, 8).join(', ')})` : ''}`); if (!g.phases.length) L.push('- No levels were written in this time.');
  L.push('', '## What I wrote in the diary', '', ...(g.diary.length ? g.diary : ['- nothing'])); if (missing.length) L.push('', '## What I did not see', '', ...missing.map((x) => `- ${x}`)); return L.join('\n') + '\n';
}
// One sentence for the diary: the places where the sound stopped, the longest first.
export function short(g) { const by = new Map(); for (const p of g.phases) if (bad(p.k)) by.set(p.k, (by.get(p.k) || 0) + p.to - p.from); return [...by].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, ms]) => `${sayOf(k)} (${Math.round(ms / 1000)} s)`); }

// When a trouble begins and when it is over: it is over after 3 minutes without a serious warning, so that several restarts are one story.
export class TroubleWatch {
  constructor({ before = 120000, calm = 180000, most = 3600000 } = {}) { Object.assign(this, { before, calm, most, from: 0, last: 0 }); }
  finish(t = Date.now()) { if (!this.from) return null; const r = { from: this.from, to: t }; this.from = 0; return r; } // the program is being stopped
  // Returns { from, to } once, when it is over (or has lasted an hour).
  update(on, t = Date.now()) { if (on) { this.from ||= t - this.before; this.last = t; } if (!this.from || (t - this.last < this.calm && t - this.from < this.most)) return null; const r = { from: this.from, to: Math.min(t, this.last + 60000) }; this.from = 0; return r; }
}
