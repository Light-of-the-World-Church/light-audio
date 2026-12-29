import { loopSpan } from './daw.mjs';
// preflight.mjs: one-button check before a service. Turns what the monitor already knows into a short list. Pure function.
const STATE = { ok: 'ok', crit: 'bad', warn: 'look', unknown: 'unknown', rest: 'unknown', info: 'look' };
// What only a person can see. A volunteer gets the same list.
export const PEOPLE = ['The VENU360 crossover is lit as usual and there is no red on its outputs.', 'The amplifiers go on last and off first.', 'The batteries of the wireless microphones are new or charged.', 'One microphone is heard quietly through the speakers.', 'The IEM of every musician works.'];
export const delayMs = (mac, sr) => (mac?.delay && sr?.buffer ? Math.round(((mac.delay.fixed + 2 * sr.buffer) / mac.delay.rate) * 10000) / 10 : null);
// Which problem stands behind a step of the way, so that a row of the check opens its explanation.
const OF = { r24: /r24$|^phantom/, avb: /^avb/, mac: /^sr3|^rate/, sr: /^superrack/, usb: /^usb/, c32: /-c32$|^sip/, main: /^main-/, out: /^r24-main/ };
// One estimate for the whole program: what Studio One says about its own song, or else the free place over the number of the tracks (24 bit, 48 kHz).
export const roomOf = (disk, daw, tracks = 0) => { const n = daw?.armed || tracks || 32; return daw?.room ? `${daw.room} by Studio One's own count` : disk ? `about ${Math.floor(disk.freeGB / (n * 0.5184))} hours with ${n} ${n === 1 ? 'track' : 'tracks'}` : ''; };
export function preflight(S, { mac = {}, sr = null, since = null, daw = null, tracks = 0, people = PEOPLE, places = null } = {}) {
  const items = S.chain.filter((n) => n.id !== 'amps' && !(n.id === 'venu' && mac.crossover === undefined)).map((n) => ({ title: n.title, state: n.id === 'venu' && n.level !== 'ok' ? 'unknown' : STATE[n.level], detail: n.detail, ...(n.level !== 'ok' && { alert: S.alerts.find((a) => OF[n.id]?.test(a.id))?.id }) }));
  const dead = S.alerts.find((a) => a.id === 'dead-channels'); const sees = S.trace.length > 0 && S.chain.find((n) => n.id === 'r24')?.level === 'ok';
  // The same rule as on the card of a channel. Muted groups are normal before the music begins, but they are said: with them nobody is heard.
  const open = S.trace.filter((t) => t.active), first = (t) => (t.stops || []).filter((x) => !x.link)[0], group = open.filter((t) => first(t)?.group), other = open.filter((t) => { const x = first(t); return x && !x.group && !x.aside; }), aside = open.filter((t) => first(t)?.aside), names = (L) => `${L.slice(0, 4).map((t) => t.name || `channel ${t.n}`).join(', ')}${L.length > 4 ? ` and ${L.length - 4} more` : ''}`, go = open.length - group.length - other.length - aside.length;
  if (places && places.size < 5) items.push({ title: 'The whole path of the sound', state: 'unknown', detail: 'The program does not read every device of this system. What it does not see, a person has to check.' });
  else items.push({ title: 'The open channels reach the hall', state: !sees ? 'unknown' : dead || other.length ? 'look' : 'ok', detail: !sees ? 'I have to see both consoles' : dead ? dead.evidence : `${go + group.length} of ${open.length}${group.length ? `, ${group.length} of them wait for a muted group` : ''}${other.length ? `. Do not reach it: ${names(other)} (${first(other[0]).text})` : ''}${aside.length ? `. Not in Main: ${names(aside)}` : ''}`, ...(dead && { alert: dead.id }) });
  if (sees && group.length) { const G = [...new Set(group.flatMap((t) => first(t).names))]; items.push({ title: 'Muted groups', state: 'look', detail: `${G.join(', ')}. ${group.length} open channels will not be heard while they are like this`, go: 'live/levels' }); }
  if (mac.disk) items.push({ title: 'Space for recording', state: mac.disk.freeGB < 150 ? 'look' : 'ok', detail: `${mac.disk.freeGB} GB free, ${roomOf(mac.disk, daw, tracks)}`, ...(mac.disk.freeGB < 150 && { alert: S.alerts.find((a) => a.id === 'disk')?.id, go: 'after/takes' }) });
  const ms = delayMs(mac, sr); if (ms !== null) items.push({ title: 'Delay through the Mac', state: 'ok', detail: `about ${String(ms).replace('.', /*=decimal*/'.')} ms by the report of macOS, without the plugins. Not measured` });
  if (daw) { // Studio One says it itself
    items.push({ title: 'Recording', state: 'ok', detail: `${daw.song ? `“${daw.song}”: ` : ''}${daw.recording ? 'recording' : 'open, but not recording'}` });
    items.push({ title: 'Tracks to record', state: !daw.armed || daw.silent.length ? 'look' : 'ok', detail: `${daw.armed} of ${daw.tracks} are ready${daw.silent.length ? `. Without an input: ${daw.silent.join(', ')}` : ''}`, go: 'before/rec' });
    items.push({ title: 'Loop', state: daw.loop ? 'look' : 'ok', detail: daw.loop ? `${['on', loopSpan(daw.loop)].filter(Boolean).join(' ')}, switch it off before recording` : 'off', go: 'before/rec' });
  } else if (mac.procs) items.push({ title: 'Recording', state: 'ok', detail: mac.procs.studioOne == null ? 'Studio One is not running' : mac.writing > 0 ? `recording (${mac.writing} files are growing)` : 'Studio One is running, but not recording' });
  if (since) { const hard = since.changes.filter((c) => !['fader', 'tone'].includes(c.kind)).length; items.push({ title: 'Changes since everything worked', state: since.missing.length ? 'unknown' : hard ? 'look' : 'ok', detail: since.missing.length ? `I cannot compare ${since.missing.join(' and ')}` : hard ? `${hard} in connections, mutes, 48V or names` : 'none in the connections and mutes', go: 'before/changes' }); }
  // Every other open warning is said here too: the check is not clean while “Live” still shows one. What a person called normal is not counted.
  const said = new Set(items.map((i) => i.alert)), own = (id) => said.has(id) || (/^group-/.test(id) && group.length > 0) || (/^rec-(loop|none)$/.test(id) && !!daw);
  for (const a of S.alerts) if ((a.level === 'crit' || a.level === 'warn') && a.verdict !== 'normal' && !own(a.id)) items.push({ title: a.title, state: a.level === 'crit' ? 'bad' : 'look', detail: a.where || '', alert: a.id });
  const n = (s) => items.filter((i) => i.state === s).length;
  const verdict = n('bad') ? 'bad' : n('unknown') ? 'unknown' : n('look') ? 'look' : 'ok';
  const text = { bad: `Not ready: ${items.filter((i) => i.state === 'bad').map((i) => i.title).join(', ')}`, unknown: `I cannot confirm: ${items.filter((i) => i.state === 'unknown').map((i) => i.title).join(', ')}`, look: `Ready, but look at: ${items.filter((i) => i.state === 'look').map((i) => i.title).join(', ')}`, ok: 'Ready, as far as the crossover' }[verdict];
  return { verdict, text, items, people };
}
