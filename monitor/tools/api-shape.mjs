// api-shape.mjs: asks a server on this Mac for everything it answers and writes down the SHAPE of the answers (names and kinds, no values).
// golden/api.json was made from the version of 28.12.2026, before the redesign. The test says when something that used to come no longer comes.
//   node tools/api-shape.mjs <port> > golden/api.json
export const GETS = ['/api/state', '/api/patch', '/api/versions', '/api/alerts', '/api/ears', '/api/guide', '/api/search?q=48V', '/api/params?c=c32&q=line/ch8', '/api/params?c=r24&q=main', '/api/recordings', '/api/history?ch=b1,m1&from=1000&to=600000'];
export const POSTS = [['/api/preflight', {}], ['/api/good', {}], ['/api/draft', { changes: [{ at: 'c32', n: 8, src: 'avb', to: 3 }] }], ['/api/ask', { text: 'Trial?' }], ['/api/norec', { on: false }], ['/api/frame', { i: 3 }], ['/api/access/code', { role: 'view' }], ['/api/watch', { on: false }], ['/api/update', {}], ['/api/comment', { id: 'names', text: 'trial' }], ['/api/solve', { id: 'names' }], ['/api/judge', { id: 'names', verdict: 'problem' }]];
export const PAGES = ['/', '/phone', '/ears', '/screen', '/pair', '/style.css', '/live.js', '/patch.js', '/plan.js', '/graph.js', '/hold.js', '/manual.js', '/app.webmanifest', '/icon-180.png', '/icon-512.png'];
export function shape(v, depth = 0) {
  if (v === null || v === undefined) return 'nothing'; if (Array.isArray(v)) return v.length ? [v.map((x) => shape(x, depth + 1)).reduce(merge)] : ['?']; if (typeof v !== 'object') return typeof v;
  const keys = Object.keys(v); if (keys.length > 6 && keys.every((k) => /^\d+$/.test(k))) return { '#': keys.map((k) => shape(v[k], depth + 1)).reduce(merge) };
  return Object.fromEntries(keys.sort().map((k) => [k, shape(v[k], depth + 1)]));
}
function merge(a, b) { if (JSON.stringify(a) === JSON.stringify(b)) return a; if (Array.isArray(a) && Array.isArray(b)) return a[0] === '?' ? b : b[0] === '?' ? a : [merge(a[0], b[0])]; if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) { const o = {}; for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) o[k] = k in a && k in b ? merge(a[k], b[k]) : a[k] ?? b[k]; return o; } return a === 'nothing' ? b : b === 'nothing' ? a : 'mixed'; }
export async function askAll(base) {
  const out = { pages: {}, gets: {}, posts: {} };
  for (const p of PAGES) { const r = await fetch(base + p, { redirect: 'manual' }); out.pages[p] = `${r.status} ${r.headers.get('content-type')}`; await r.arrayBuffer(); }
  await fetch(base + '/api/frame', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"i":3}' });
  for (const g of GETS) { const r = await fetch(base + g); out.gets[g] = { status: r.status, shape: shape(await r.json()) }; }
  for (const [p, b] of POSTS) { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); out.posts[p] = { status: r.status, shape: shape(await r.json()) }; }
  return out;
}
// What the old answer had and the new one has not. New things are welcome.
export function lost(was, is, at = '') {
  if (was === '?' || was === 'nothing' || was === 'mixed' || is === 'mixed') return []; if (is === undefined) return [`${at}: missing`]; if (is === '?' || is === 'nothing') return [];
  if (Array.isArray(was)) return Array.isArray(is) ? lost(was[0], is[0], `${at}[]`) : [`${at}: was a list`]; if (typeof was === 'object') return typeof is !== 'object' || Array.isArray(is) ? [`${at}: was an object`] : Object.keys(was).flatMap((k) => lost(was[k], is[k], `${at}.${k}`)); return was === is ? [] : [`${at}: was ${was}, now ${typeof is === 'object' ? 'an object' : is}`];
}
if (process.argv[1]?.endsWith('api-shape.mjs')) console.log(JSON.stringify(await askAll(`http://localhost:${process.argv[2]}`), null, 1));
