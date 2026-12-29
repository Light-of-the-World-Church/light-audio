// live.js: shared by all screens. Keeps the connection, knows when it is stale, draws the state marks.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const WORD = { ok: 'fine', warn: 'attention', crit: 'urgent', info: 'good to know', unknown: 'no data', rest: 'resting' };
// A different shape for each state, so that it reads without colour.
const SHAPE = {
  ok: '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 10.4l2.8 2.8L14.2 7.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  warn: '<path d="M10 1.6L19 18H1z" fill="currentColor"/><path d="M10 7v5M10 14.4v.8" stroke="var(--bg)" stroke-width="2.2" stroke-linecap="round"/>',
  crit: '<path d="M10 .6L19.4 10 10 19.4.6 10z" fill="currentColor"/><path d="M7 7l6 6M13 7l-6 6" stroke="var(--bg)" stroke-width="2.4" stroke-linecap="round"/>',
  info: '<rect x="2" y="2" width="16" height="16" rx="3" fill="currentColor"/><path d="M10 9v5M10 5.6v.6" stroke="var(--bg)" stroke-width="2.4" stroke-linecap="round"/>',
  unknown: '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3.2 3"/>',
  rest: '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 10h8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' };
const mark = (level) => `<svg class="mark l-${level}" viewBox="0 0 20 20" role="img" aria-label="${WORD[level]}">${SHAPE[level]}</svg>`;
const time = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const bgDay = (t, o = { day: 'numeric', month: 'long' }) => new Date(t).toLocaleDateString('en-GB', o);
const since = (t) => (new Date(t).toDateString() === new Date().toDateString() ? `since ${time(t)}` : `from ${new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, ${time(t)}`);
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
// Where a channel stops now. A level that is really read on the 32 is stronger than a cable that is said to be broken.
const stopNow = (stops, a) => (stops || []).find((x) => !(x.link && a && !a.silent)) || null;
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

// The link counts as good only while the server keeps answering. After 6 s of silence the screen says so and locks its buttons.
const Live = { state: null, fresh: false, last: 0, subs: [], linkSubs: [], levelSubs: [], tempoSubs: [],
  v: null,
  // A new version of the pages: load again, but never while someone is writing.
  renew(v) { this.v ??= v; const a = document.activeElement; if (v && v !== this.v && !(a?.matches?.('input,textarea') && a.value) && !document.querySelector('dialog[open] textarea')) location.reload(); },
  // One stream from the Mac. A phone that slept, or left the network, comes back to a dead stream, so it is opened again without loading the page: what is on the screen and what was typed stay.
  open() { this.tried = Date.now(); this.es?.close(); const es = this.es = new EventSource('/api/events'), beat = () => { this.last = Date.now(); this.wait = 6000; this.setLink(true); }, on = (k, f) => es.addEventListener(k, (e) => { beat(); if (f) f(JSON.parse(e.data)); });
    es.onmessage = (e) => { beat(); this.state = JSON.parse(e.data); this.renew(this.state.v); this.subs.forEach((f) => f(this.state)); }; on('beat'); on('levels', (d) => { this.levels = d; this.levelSubs.forEach((f) => f(d)); }); on('tempo', (d) => this.tempoSubs.forEach((f) => f(d))); },
  // 401 = this device was removed from the list, so it needs a new code.
  watch() { const quiet = Date.now() - this.last; if (quiet > 6000) this.setLink(false); if (document.hidden || quiet < 6000 || Date.now() - this.tried < this.wait) return; this.wait = Math.min(30000, this.wait * 1.5); fetch('/api/state').then((r) => { if (r.status === 401) location.href = '/pair'; }).catch(() => {}); this.open(); },
  start() { this.last = Date.now(); this.wait = 6000; this.open(); setInterval(() => this.watch(), 1000); const back = () => { if (document.hidden) return; this.wait = 1000; this.watch(); }; document.addEventListener('visibilitychange', back); addEventListener('online', back); addEventListener('pageshow', back); },
  setLink(ok) { if (ok === this.fresh) return; this.fresh = ok; document.querySelectorAll('.lost').forEach((x) => { x.hidden = ok; }); this.linkSubs.forEach((f) => f(ok)); } };

// Buttons that need the Mac are locked while there is no link to it. The page itself stays, with what was last seen.
Live.linkSubs.push((ok) => document.documentElement.classList.toggle('nolink', !ok));
// “See as”: a technician looks at the page of another mode. A strip says so and leads back.
if (new URLSearchParams(location.search).has('as')) addEventListener('DOMContentLoaded', () => { const b = document.createElement('div'); b.className = 'banner as'; b.innerHTML = `<span>You are looking as ${{ view: 'Volunteer', music: 'Musician', team: 'Technician' }[new URLSearchParams(location.search).get('as')] || 'another mode'}.</span><a class="btn" href="/">Go back</a>`; document.body.prepend(b); });

const prefs = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
function applyPrefs() { const t = prefs.get('theme'); if (t) document.documentElement.dataset.theme = t; document.documentElement.dataset.touch = prefs.get('touch') || 'off'; }
applyPrefs();
