// ears.mjs: the in-ear mixes, only to look at. Every mix is on the 24R, except the few that the 32 makes itself. Pure.
const isEar = (x) => /iem|in-?ear/i.test(x.name || '') && !x.group;
export function earsOf({ r24, c32 }) {
  const all = [['r24', r24], ['c32', c32]].flatMap(([con, m]) => (m?.aux || []).filter((x) => isEar(x) && !(x.pair && x.n % 2 === 0)).map((x) => ({ con, m, x })));
  const list = all.map(({ con, m, x }) => ({ id: `${con}-${x.n}`, con, n: x.n, name: x.name, who: x.name.replace(/\s*(iem|in-?ear)\s*/i, ' ').trim() || x.name, fader: x.fader, mute: !!x.mute, pair: !!x.pair, rows: m.channels.filter((c) => c.sends?.[x.n]).map((c) => ({ n: c.n, name: c.name || `Channel ${c.n}`, v: c.sends[x.n], ...(c.mute && { mute: true }) })) }));
  return list.filter((e) => e.rows.length || !list.some((y) => y !== e && y.who === e.who && y.rows.length)); // the 32 keeps empty copies of two of them
}
