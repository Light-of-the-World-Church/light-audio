import { loopSpan } from './daw.mjs';
// preflight.mjs: one-button check before a service. Turns what the monitor already knows into a short list. Pure function.
const STATE = { ok: 'ok', crit: 'bad', warn: 'look', unknown: 'unknown', rest: 'unknown', info: 'look' };
// What only a person can see. A volunteer gets the same list.
export const PEOPLE = ['Кросоувърът VENU360 свети нормално и няма червено на изходите.', 'Усилвателите се пускат последни и се гасят първи.', 'Батериите на безжичните микрофони са сменени или заредени.', 'Един микрофон се чува тихо през колоните.', 'IEM на всеки музикант работи.'];
export const delayMs = (mac, sr) => (mac?.delay && sr?.buffer ? Math.round(((mac.delay.fixed + 2 * sr.buffer) / mac.delay.rate) * 10000) / 10 : null);
// Which problem stands behind a step of the way, so that a row of the check opens its explanation.
const OF = { r24: /r24$|^phantom/, avb: /^avb/, mac: /^sr3|^rate/, sr: /^superrack/, usb: /^usb/, c32: /-c32$|^sip/, main: /^main-/, out: /^r24-main/ };
// One estimate for the whole program: what Studio One says about its own song, or else the free place over the number of the tracks (24 bit, 48 kHz).
export const roomOf = (disk, daw, tracks = 0) => { const n = daw?.armed || tracks || 32; return daw?.room ? `${daw.room} по сметката на Studio One` : disk ? `около ${Math.floor(disk.freeGB / (n * 0.5184))} часа при ${n} ${n === 1 ? 'писта' : 'писти'}` : ''; };
export function preflight(S, { mac = {}, sr = null, since = null, daw = null, tracks = 0 } = {}) {
  const items = S.chain.filter((n) => n.id !== 'amps' && !(n.id === 'venu' && mac.crossover === undefined)).map((n) => ({ title: n.title, state: n.id === 'venu' && n.level !== 'ok' ? 'unknown' : STATE[n.level], detail: n.detail, ...(n.level !== 'ok' && { alert: S.alerts.find((a) => OF[n.id]?.test(a.id))?.id }) }));
  const dead = S.alerts.find((a) => a.id === 'dead-channels'); const sees = S.trace.length > 0 && S.chain.find((n) => n.id === 'r24')?.level === 'ok';
  // The same rule as on the card of a channel. Muted groups are normal before the music begins, but they are said: with them nobody is heard.
  const open = S.trace.filter((t) => t.active), first = (t) => (t.stops || []).filter((x) => !x.link)[0], group = open.filter((t) => first(t)?.group), other = open.filter((t) => { const x = first(t); return x && !x.group && !x.aside; }), aside = open.filter((t) => first(t)?.aside), names = (L) => `${L.slice(0, 4).map((t) => t.name || `канал ${t.n}`).join(', ')}${L.length > 4 ? ` и още ${L.length - 4}` : ''}`, go = open.length - group.length - other.length - aside.length;
  items.push({ title: 'Отворените канали стигат до залата', state: !sees ? 'unknown' : dead || other.length ? 'look' : 'ok', detail: !sees ? 'трябва да виждам и двата пулта' : dead ? dead.evidence : `${go + group.length} от ${open.length}${group.length ? `, от тях ${group.length} чакат група на mute` : ''}${other.length ? `. Не стигат: ${names(other)} (${first(other[0]).text})` : ''}${aside.length ? `. Не влизат в Main: ${names(aside)}` : ''}`, ...(dead && { alert: dead.id }) });
  if (sees && group.length) { const G = [...new Set(group.flatMap((t) => first(t).names))]; items.push({ title: 'Спрени групи', state: 'look', detail: `${G.join(', ')}. ${group.length} отворени канала няма да се чуват, докато са така`, go: 'live/levels' }); }
  if (mac.disk) items.push({ title: 'Място за запис', state: mac.disk.freeGB < 150 ? 'look' : 'ok', detail: `${mac.disk.freeGB} GB свободни, ${roomOf(mac.disk, daw, tracks)}`, ...(mac.disk.freeGB < 150 && { alert: S.alerts.find((a) => a.id === 'disk')?.id, go: 'after/takes' }) });
  const ms = delayMs(mac, sr); if (ms !== null) items.push({ title: 'Закъснение през Мака', state: 'ok', detail: `около ${String(ms).replace('.', ',')} ms по отчета на macOS, без плъгините. Не е измерено` });
  if (daw) { // Studio One says it itself
    items.push({ title: 'Запис', state: 'ok', detail: `${daw.song ? `„${daw.song}“: ` : ''}${daw.recording ? 'записва' : 'отворена, но не записва'}` });
    items.push({ title: 'Писти за запис', state: !daw.armed || daw.silent.length ? 'look' : 'ok', detail: `${daw.armed} от ${daw.tracks} са готови${daw.silent.length ? `. Без вход: ${daw.silent.join(', ')}` : ''}`, go: 'before/rec' });
    items.push({ title: 'Повтаряне (loop)', state: daw.loop ? 'look' : 'ok', detail: daw.loop ? `${['включено', loopSpan(daw.loop)].filter(Boolean).join(' ')}, изключи го преди запис` : 'изключено', go: 'before/rec' });
  } else if (mac.procs) items.push({ title: 'Запис', state: 'ok', detail: mac.procs.studioOne == null ? 'Studio One не е пуснат' : mac.writing > 0 ? `записва (${mac.writing} файла растат)` : 'Studio One е пуснат, но не записва' });
  if (since) { const hard = since.changes.filter((c) => !['fader', 'tone'].includes(c.kind)).length; items.push({ title: 'Промени, откакто всичко работеше', state: since.missing.length ? 'unknown' : hard ? 'look' : 'ok', detail: since.missing.length ? `не мога да сравня ${since.missing.join(' и ')}` : hard ? `${hard} във връзки, mute, 48V или имена` : 'няма във връзките и mute', go: 'before/changes' }); }
  const n = (s) => items.filter((i) => i.state === s).length;
  const verdict = n('bad') ? 'bad' : n('unknown') ? 'unknown' : n('look') ? 'look' : 'ok';
  const text = { bad: `Не е готово: ${items.filter((i) => i.state === 'bad').map((i) => i.title).join(', ')}`, unknown: `Не мога да потвърдя: ${items.filter((i) => i.state === 'unknown').map((i) => i.title).join(', ')}`, look: `Готово е, но виж: ${items.filter((i) => i.state === 'look').map((i) => i.title).join(', ')}`, ok: 'Готово е до кросоувъра' }[verdict];
  return { verdict, text, items, people: PEOPLE };
}
