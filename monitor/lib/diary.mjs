// diary.mjs: turns finished moves into a few readable lines. Pure: takes moves, returns texts. Nothing is lost: every single change also goes to the raw file on this Mac.
import { SOURCES } from './state.mjs';
const WORDS = { mute: 'mute', fader: 'фейдър', source: 'вход', send: 'Digital Send Source', phantom: '48V', gain: 'gain', name: 'име', patch: 'изходен патч', scene: 'сцена', clock: 'AVB часовник', tone: 'тон/динамика' };
const SRC = { analog: 'аналог', avb: 'мрежа', usb: 'USB', sd: 'SD карта' };
export const show = (w, v) => (w.kind === 'source' && /inputsrc$/.test(w.path || '') && typeof v === 'number' ? SRC[SOURCES[Math.round(v * 3)]] ?? String(v) : w.kind === 'send' && v !== undefined ? (v ? 'цифров' : 'аналог') : typeof v === 'boolean' ? (v ? 'вкл.' : 'изкл.') : typeof v === 'number' ? String(Math.round(v * 100) / 100) : v ?? '?');
const NAMED = (n) => !/^Ax \d+$/.test(n); // "Ax 4" is only the right half of a stereo pair
const uniq = (a) => [...new Set(a)];
export function diaryLines(all, nameOf, label) {
  if (!all.length) return []; const scene = all.find((w) => w.kind === 'scene'), out = [], left = [];
  if (scene || all.length > 40) return [`${label}: ${scene ? `извикана е сцена/проект „${scene.to}“` : 'много промени наведнъж'} (${all.length} следени параметъра)`];
  const mutes = all.filter((w) => w.kind === 'mute' && typeof w.to === 'boolean'), faders = all.filter((w) => w.kind === 'fader'), name = (w) => nameOf(w.strip), what = (list) => { const n = uniq(list.map(name).filter(NAMED)); return n.length > 8 ? `${n.slice(0, 8).join(', ')} и още ${n.length - 8}` : n.join(', '); };
  for (const to of [true, false]) { const m = mutes.filter((w) => w.to === to && NAMED(name(w))); if (uniq(m.map(name)).length >= 3) { const groups = m.every((w) => /^(aux|sub)\//.test(w.strip)); out.push(`${label}: ${to ? 'спрени' : 'пуснати'} заедно${groups ? ' групи' : ''}: ${what(m)}${to && groups ? ' (режим проповед)' : ''}`); } else left.push(...m); }
  const rides = uniq(faders.map((w) => `${name(w)} ${show(w, w.from)} → ${show(w, w.to)}`)); // both halves of a stereo pair move together: said once
  if (rides.length >= 3) out.push(`${label}, фейдъри: ${rides.slice(0, 10).join(', ')}${rides.length > 10 ? ` и още ${rides.length - 10}` : ''}`); else left.push(...faders);
  left.push(...all.filter((w) => !mutes.includes(w) && !faders.includes(w)));
  for (const w of left) out.push(`${label}${w.kind === 'clock' || w.kind === 'patch' ? '' : `, ${name(w)}`}: ${WORDS[w.kind]}${w.kind === 'tone' ? ' е пипан' : ` ${show(w, w.from)} → ${show(w, w.to)}`}`);
  return uniq(out);
}
