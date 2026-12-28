import { loopSpan } from './daw.mjs';
// preflight.mjs: one-button check before a service. Turns what the monitor already knows into a short list. Pure function.
const STATE = { ok: 'ok', crit: 'bad', warn: 'look', unknown: 'unknown', rest: 'unknown', info: 'look' };
// What only a person can see. A volunteer gets the same list.
export const PEOPLE = ['Кросоувърът VENU360 свети нормално и няма червено на изходите.', 'Усилвателите се пускат последни и се гасят първи.', 'Батериите на безжичните микрофони са сменени или заредени.', 'Един микрофон се чува тихо през колоните.', 'IEM на всеки музикант работи.'];
export const delayMs = (mac, sr) => (mac?.delay && sr?.buffer ? Math.round(((mac.delay.fixed + 2 * sr.buffer) / mac.delay.rate) * 10000) / 10 : null);
export function preflight(S, { mac = {}, sr = null, since = null, daw = null } = {}) {
  const items = S.chain.filter((n) => n.id !== 'amps' && !(n.id === 'venu' && mac.crossover === undefined)).map((n) => ({ title: n.title, state: n.id === 'venu' && n.level !== 'ok' ? 'unknown' : STATE[n.level], detail: n.detail }));
  const dead = S.alerts.find((a) => a.id === 'dead-channels'); const sees = S.trace.length > 0 && S.chain.find((n) => n.id === 'r24')?.level === 'ok';
  items.push({ title: 'Всеки отворен канал има път', state: !sees ? 'unknown' : dead ? 'look' : 'ok', detail: !sees ? 'трябва да виждам и двата пулта' : dead ? dead.evidence : `${S.trace.filter((t) => t.active).length} отворени канала` });
  if (mac.disk) items.push({ title: 'Място за запис', state: mac.disk.freeGB < 150 ? 'look' : 'ok', detail: `${mac.disk.freeGB} GB свободни, около ${Math.floor(mac.disk.freeGB / 16.6)} часа при 32 канала` });
  const ms = delayMs(mac, sr); if (ms !== null) items.push({ title: 'Закъснение през Мака', state: 'ok', detail: `около ${String(ms).replace('.', ',')} ms по отчета на macOS, без плъгините. Не е измерено` });
  if (daw) { // Studio One says it itself
    items.push({ title: 'Запис', state: 'ok', detail: `${daw.song ? `„${daw.song}“: ` : ''}${daw.recording ? 'записва' : 'отворена, но не записва'}` });
    items.push({ title: 'Писти за запис', state: !daw.armed || daw.silent.length ? 'look' : 'ok', detail: `${daw.armed} от ${daw.tracks} са готови${daw.silent.length ? `. Без вход: ${daw.silent.join(', ')}` : ''}` });
    items.push({ title: 'Повтаряне (loop)', state: daw.loop ? 'look' : 'ok', detail: daw.loop ? `${['включено', loopSpan(daw.loop)].filter(Boolean).join(' ')}, изключи го преди запис` : 'изключено' });
  } else if (mac.procs) items.push({ title: 'Запис', state: 'ok', detail: mac.procs.studioOne == null ? 'Studio One не е пуснат' : mac.writing > 0 ? `записва (${mac.writing} файла растат)` : 'Studio One е пуснат, но не записва' });
  if (since) { const hard = since.changes.filter((c) => !['fader', 'tone'].includes(c.kind)).length; items.push({ title: 'Промени, откакто всичко работеше', state: since.missing.length ? 'unknown' : hard ? 'look' : 'ok', detail: since.missing.length ? `не мога да сравня ${since.missing.join(' и ')}` : hard ? `${hard} във връзки, mute, 48V или имена` : 'няма във връзките и mute' }); }
  const n = (s) => items.filter((i) => i.state === s).length;
  const verdict = n('bad') ? 'bad' : n('unknown') ? 'unknown' : n('look') ? 'look' : 'ok';
  const text = { bad: `Не е готово: ${items.filter((i) => i.state === 'bad').map((i) => i.title).join(', ')}`, unknown: `Не мога да потвърдя: ${items.filter((i) => i.state === 'unknown').map((i) => i.title).join(', ')}`, look: `Готово е, но виж: ${items.filter((i) => i.state === 'look').map((i) => i.title).join(', ')}`, ok: 'Готово е до кросоувъра' }[verdict];
  return { verdict, text, items, people: PEOPLE };
}
