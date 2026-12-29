// Behringer X32 and Midas M32, over OSC (UDP 10023). Written from the description by Patrick-Gilles Maillot (docs/your-system.md has the link) and tried only against tools/stand-in-x32.mjs,
// which answers as the description says. Nobody has tried it on a real console yet: if you do, tell us what was different.
import { OscAsker } from '../lib/osc.mjs';
export const cards = ['behringer-x32-midas-m32'], PORT = 10023;
const two = (n) => String(n).padStart(2, '0'), each = (n) => Array.from({ length: n }, (_, i) => i + 1), GROUPS = ['1-8', '9-16', '17-24', '25-32'], FOURS = ['1-4', '5-8', '9-12', '13-16'];
// All that may ever leave: these addresses, without a value. /xremote asks the console to tell us of changes for the next ten seconds.
export const MAY = [/^\/(info|status|xremote)$/, /^\/ch\/(0[1-9]|[12]\d|3[0-2])\/config\/(name|source)$/, /^\/ch\/(0[1-9]|[12]\d|3[0-2])\/mix\/(on|fader|st|(0[1-9]|1[0-6])\/on)$/, /^\/bus\/(0[1-9]|1[0-6])\/(config\/name|mix\/(on|st))$/, /^\/main\/st\/mix\/on$/, /^\/config\/routing\/(IN|CARD)\/(1-8|9-16|17-24|25-32)$/, /^\/config\/routing\/OUT\/(1-4|5-8|9-12|13-16)$/, /^\/outputs\/main\/(0[1-9]|1[0-6])\/src$/, /^\/-show\/prepos\/current$/, /^\/-show\/showfile\/scene\/0\d\d\/name$/];
export const WORDS = [['/meters', '/meters/1']];
export const SETTINGS = [...GROUPS.flatMap((g) => [`/config/routing/IN/${g}`, `/config/routing/CARD/${g}`]), ...FOURS.map((g) => `/config/routing/OUT/${g}`), ...each(16).flatMap((n) => [`/bus/${two(n)}/config/name`, `/bus/${two(n)}/mix/on`, `/bus/${two(n)}/mix/st`, `/outputs/main/${two(n)}/src`]), '/main/st/mix/on', '/-show/prepos/current', ...each(32).flatMap((n) => [`/ch/${two(n)}/config/name`, `/ch/${two(n)}/config/source`, `/ch/${two(n)}/mix/on`, `/ch/${two(n)}/mix/fader`, `/ch/${two(n)}/mix/st`, ...each(16).map((b) => `/ch/${two(n)}/mix/${two(b)}/on`)])];
// A block of eight sockets behind a group: 0–3 the sockets of the console, 4–9 AES50 A, 10–15 AES50 B, 16–19 the card (USB, Dante …).
export const blockOf = (v) => (!Number.isInteger(v) || v < 0 ? null : v < 4 ? { by: 'analog', from: v * 8 } : v < 10 ? { by: 'aes50', from: (v - 4) * 8 } : v < 16 ? { by: 'aes50', from: 48 + (v - 10) * 8 } : v < 20 ? { by: 'card', from: (v - 16) * 8 } : null);
// What one of the sixteen outputs can carry: 1–2 Main, 4–19 a mix bus, 26–57 a channel directly.
export const outOf = (v, bus) => (v === 1 || v === 2 ? { mix: 'Main' } : v >= 4 && v <= 19 ? { mix: bus(v - 3) } : v >= 26 && v <= 57 ? { ch: v - 25 } : null);
const db = (x) => (x > 0 ? 20 * Math.log10(x) : -90);
export function modelOf(got, { card = 'usb', levels = null } = {}) {
  const v = (a) => got.get(a), kind = (b) => (b.by === 'card' ? card : b.by), names = new Map(), taken = new Set(['main']), bus = (n) => names.get(n), input = (n) => { const b = blockOf(v(`/config/routing/IN/${GROUPS[Math.floor((n - 1) / 8)]}`)); return b && { by: kind(b), n: b.from + (n - 1) % 8 + 1 }; };
  for (const n of each(16)) { let t = String(v(`/bus/${two(n)}/config/name`) || `Bus ${n}`); if (taken.has(t.toLowerCase())) t = `${t} (bus ${n})`; taken.add(t.toLowerCase()); names.set(n, t); }
  const channels = each(32).map((n) => { const c = `/ch/${two(n)}`, s = v(`${c}/config/source`), from = s >= 1 && s <= 32 ? input(s) : null; return { n, name: v(`${c}/config/name`) || '', mute: v(`${c}/mix/on`) === 0, ...(v(`${c}/mix/fader`) === 0 && { down: true }), ...(from && { from: [from] }), to: [...(v(`${c}/mix/st`) === 1 ? ['Main'] : []), ...each(16).filter((b) => v(`${c}/mix/${two(b)}/on`) === 1).map(bus)], ...(levels && { db: db(levels[n - 1] || 0) }) }; });
  const mixes = [{ name: 'Main', mute: v('/main/st/mix/on') === 0 }, ...each(16).map((n) => ({ name: bus(n), mute: v(`/bus/${two(n)}/mix/on`) === 0, ...(v(`/bus/${two(n)}/mix/st`) === 1 && { to: ['Main'] }) }))];
  // Blocks 0–19 go straight from a socket to the card; 20 and 21 are the outputs 1–16; the rest of the list (P16, Aux) is not followed.
  const main = each(16).map((n) => ({ n, o: outOf(v(`/outputs/main/${two(n)}/src`), bus) })), outs = [];
  // The sockets at the back go in fours: 0–19 = the first or the second half of a block of eight, 20 and 21 = the outputs 1–8 and 9–16.
  FOURS.forEach((g, k) => { const x = v(`/config/routing/OUT/${g}`), half = (k % 2) * 4, b = blockOf(x); for (let i = 0; i < 4; i++) { const at = { by: 'analog', n: k * 4 + i + 1 }; if (b) outs.push({ ...at, in: { by: kind(b), n: b.from + half + i + 1 } }); else if (x === 20 || x === 21) { const m = main[(x - 20) * 8 + half + i]; if (m.o) outs.push({ ...at, ...m.o }); } } });
  GROUPS.forEach((g, k) => { const x = v(`/config/routing/CARD/${g}`), b = blockOf(x); for (let i = 0; i < 8; i++) { const at = { by: card, n: k * 8 + i + 1 }; if (b) outs.push({ ...at, in: { by: kind(b), n: b.from + i + 1 } }); else if (x === 20 || x === 21) { const m = main[(x - 20) * 8 + i]; if (m.o) outs.push({ ...at, ...m.o }); } } });
  return { channels, mixes, outs };
}

// First every setting once, eight at a time, because a console on a weak network loses questions that come all together; what did not answer is asked again, three times at most.
// After that the console tells its changes by itself, and we only say every eight seconds that we still listen.
export function start({ id, host, device = {}, meters = false, tell, broke = () => {}, Asker = OscAsker, pace = 25 }) {
  if (!host) { tell({ online: false, say: 'Its address is not in site.json' }); return () => {}; }
  const [name, port] = String(host).split(':'), osc = new Asker({ host: name, port: Number(port) || PORT, may: MAY, words: WORDS }), known = new Set(SETTINGS), got = new Map(), card = String(device?.slot || 'usb').toLowerCase(), timers = [], every = (ms, f) => timers.push(setInterval(f, ms));
  let online = false, ready = false, queue = [], tries = 0, quiet = 0, heard = 0, soon = null, model = '', scene = '', levels = null;
  const gap = () => SETTINGS.filter((a) => !got.has(a)), listen = () => { osc.ask('/xremote'); if (meters) osc.ask('/meters', '/meters/1'); }, later = () => { soon ??= setTimeout(say, 300); };
  const say = () => { soon = null; if (!online || !ready) return; const n = gap().length; tell({ online: true, ...(n && { level: 'warn' }), say: [model, scene && `scene “${scene}”`, n && `${n} settings did not answer`].filter(Boolean).join(', '), ...modelOf(got, { card, levels }) }); };
  const answer = (a, args) => {
    heard = Date.now(); if (a === '/info') { model = String(args[2] || 'X32'); if (!online) { online = true; ready = false; got.clear(); queue = [...SETTINGS]; tries = 0; } return; }
    if (a === '/meters/1' && Buffer.isBuffer(args[0]) && args[0].length >= 132) { const now = each(32).map((n) => args[0].readFloatLE(n * 4)); levels = now.map((x, i) => Math.max(x, (levels?.[i] || 0) * 0.8)); return; } // how many numbers follow, then the 32 inputs; a peak falls slowly, so that a short sound is seen too
    if (/\/showfile\/scene\//.test(a)) { scene = String(args[0] || ''); return later(); }
    if (!known.has(a) || !args.length) return; const was = got.get(a); got.set(a, args[0]); if (was === args[0]) return; if (ready) later();
    if (a === '/-show/prepos/current') { scene = ''; if (args[0] >= 0 && args[0] < 100) osc.ask(`/-show/showfile/scene/${String(args[0]).padStart(3, '0')}/name`); if (was !== undefined) queue = [...SETTINGS]; } }; // another scene moves everything, so all of it is read again
  osc.on('broke', broke); osc.on('answer', answer);
  every(pace, () => { if (!online) return; if (queue.length) { for (const a of queue.splice(0, 8)) osc.ask(a); quiet = 10; return; } if (ready || quiet-- > 0) return; const left = gap(); if (left.length && tries++ < 3) { queue = left; return; } ready = true; listen(); say(); });
  every(8000, () => ready && online && listen()); if (meters) every(500, () => levels && say());
  every(3000, () => { if (online && Date.now() - heard > 10000) { online = false; levels = null; queue = []; tell({ online: false, say: 'It stopped answering' }); } osc.ask('/info'); });
  tell({ online: false, say: 'Waiting for an answer' }); osc.ask('/info'); return () => { clearTimeout(soon); for (const t of timers) clearInterval(t); osc.close(); };
}
