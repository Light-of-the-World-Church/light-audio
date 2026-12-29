// diary.mjs: turns finished moves into a few readable lines. Pure: takes moves, returns texts. Nothing is lost: every single change also goes to the raw file on this Mac.
import { SOURCES } from './state.mjs';
const WORDS = { mute: 'mute', fader: /*=word*/'fader', source: 'input', send: 'Digital Send Source', phantom: '48V', gain: 'gain', name: 'name', patch: 'output patch', scene: /*=word*/'scene', clock: 'AVB clock', tone: 'tone/dynamics' };
const SRC = { analog: 'analog', avb: 'network', usb: 'USB', sd: 'SD card' };
export const show = (w, v) => (w.kind === 'source' && /inputsrc$/.test(w.path || '') && typeof v === 'number' ? SRC[SOURCES[Math.round(v * 3)]] ?? String(v) : w.kind === 'send' && v !== undefined ? (v ? 'digital' : 'analog') : typeof v === 'boolean' ? (v ? 'on' : 'off') : typeof v === 'number' ? String(Math.round(v * 100) / 100) : v ?? '?');
const NAMED = (n) => !/^Ax \d+$/.test(n); // "Ax 4" is only the right half of a stereo pair
const uniq = (a) => [...new Set(a)];
export function diaryLines(all, nameOf, label) {
  if (!all.length) return []; const scene = all.find((w) => w.kind === 'scene'), out = [], left = [];
  if (scene || all.length > 40) return [`${label}: ${scene ? `scene/project “${scene.to}” was loaded` : 'many changes at once'} (${all.length} watched parameters)`];
  const mutes = all.filter((w) => w.kind === 'mute' && typeof w.to === 'boolean'), faders = all.filter((w) => w.kind === 'fader'), name = (w) => nameOf(w.strip), what = (list) => { const n = uniq(list.map(name).filter(NAMED)); return n.length > 8 ? `${n.slice(0, 8).join(', ')} and ${n.length - 8} more` : n.join(', '); };
  for (const to of [true, false]) { const m = mutes.filter((w) => w.to === to && NAMED(name(w))); if (uniq(m.map(name)).length >= 3) { const groups = m.every((w) => /^(aux|sub)\//.test(w.strip)); out.push(`${label}: ${to ? 'muted' : 'opened'} together${groups ? ' groups' : ''}: ${what(m)}${to && groups ? ' (sermon mode)' : ''}`); } else left.push(...m); }
  const rides = uniq(faders.map((w) => `${name(w)} ${show(w, w.from)} → ${show(w, w.to)}`)); // both halves of a stereo pair move together: said once
  if (rides.length >= 3) out.push(`${label}, faders: ${rides.slice(0, 10).join(', ')}${rides.length > 10 ? ` and ${rides.length - 10} more` : ''}`); else left.push(...faders);
  left.push(...all.filter((w) => !mutes.includes(w) && !faders.includes(w)));
  for (const w of left) out.push(`${label}${w.kind === 'clock' || w.kind === 'patch' ? '' : `, ${name(w)}`}: ${WORDS[w.kind]}${w.kind === 'tone' ? ' was changed' : ` ${show(w, w.from)} → ${show(w, w.to)}`}`);
  return uniq(out);
}
