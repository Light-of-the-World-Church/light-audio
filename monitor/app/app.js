// app.js: the frame of the program: the four places, the search, the settings, the path of the sound and the state of the recording. The same on every page.
const $ = (id) => document.getElementById(id), bg = (x, d = 0) => x.toFixed(d).replace('.', ',');
const setHtml = (el, html) => { if (el.dataset.h !== html && !el.contains(document.activeElement?.closest('input,textarea'))) { el.dataset.h = html; el.innerHTML = html; } };
const when = (t) => new Date(t).toLocaleString('bg-BG', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }), dayTime = (t) => `${bgDay(t)} в ${time(t)}`;
const getJson = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
const NAMED = { r24: '24R', c32: '32-ката', sr: 'SuperRack', song: 'Studio One' };

// ---- the four places, by the way the day goes. The old addresses (#wires, #levels …) keep opening the same thing.
const PLACES = {
  before: { title: 'Преди служба', views: { check: 'Проверка', eyes: 'Провери с очи', rec: 'Записът', changes: 'Какво се промени', good: 'Запомни, че работи' } },
  live: { title: 'На живо', views: {} },
  after: { title: 'След служба', views: { issues: 'Проблеми', takes: 'Записано', diary: 'Дневник', ask: 'Въпроси' } },
  system: { title: 'Системата', views: { wires: 'Връзки', help: 'Правила и ръководства', players: 'За музиканти', deep: 'Параметри', versions: 'Версии', access: 'Телефони и достъп' } } };
const OLD = { now: 'live', check: 'before/check', levels: 'live', tempo: 'live', rec: 'before/rec', wires: 'system/wires', deep: 'system/deep', versions: 'system/versions', devices: 'system/access', help: 'system/help', players: 'system/players', diary: 'after/diary', changes: 'before/changes', ask: 'after/ask', service: 'live', record: 'before/rec', library: 'system/help', book: 'after/diary' };
const may = (v) => v !== 'access' || !Live.state || Live.state.role === 'owner', lastIn = {}, narrow = matchMedia('(max-width:900px)'), at = { place: 'live', view: '' }, onShow = {};
const isAt = (place, view) => at.place === place && (!view || at.view === view);
$('places').innerHTML = Object.entries(PLACES).map(([k, p], i) => `<button data-p="${k}" title="Клавиш ${i + 1}">${p.title}<span class="badge"></span></button>`).join('');
function show(route) {
  route = OLD[route] || route; let [place, view] = String(route).split('/'); if (!PLACES[place]) { place = 'live'; view = ''; } const views = Object.keys(PLACES[place].views).filter(may), asked = views.includes(view);
  if (!asked) view = views.includes(lastIn[place]) ? lastIn[place] : views[0] || ''; if (asked) lastIn[place] = view; Object.assign(at, { place, view, asked });
  document.documentElement.dataset.place = place; document.documentElement.dataset.view = view;
  for (const x of document.querySelectorAll('[data-place]')) if (x !== document.documentElement) x.hidden = x.dataset.place !== place;
  for (const x of document.querySelectorAll(`#content [data-place="${place}"] [data-view]`)) x.hidden = x.dataset.view !== view;
  for (const s of document.querySelectorAll('.split')) s.classList.toggle('open', asked);
  for (const b of $('places').children) b.toggleAttribute('aria-current', b.dataset.p === place); for (const b of document.querySelectorAll('.steps button,.menu2 button')) b.toggleAttribute('aria-current', b.dataset.go === `${place}/${view}`);
  document.title = `${view && asked ? PLACES[place].views[view] : PLACES[place].title} · Светлина - Аудио`; const want = `#${place}${asked ? `/${view}` : ''}`; if (location.hash !== want) history.replaceState(null, '', want);
  for (const b of document.querySelectorAll('.menu2 [aria-current],#places [aria-current]')) { const box = b.parentElement; if (box.scrollWidth > box.clientWidth) box.scrollLeft = b.offsetLeft - (box.clientWidth - b.offsetWidth) / 2; }
  onShow.any?.(); onShow[place]?.(view); onShow[`${place}/${view}`]?.();
}
const go = (route) => { const r = OLD[route] || route; if (location.hash === `#${r}`) show(r); else location.hash = r; scrollTo(0, 0); };
addEventListener('hashchange', () => { show(location.hash.slice(1)); });
document.addEventListener('click', (e) => { const g = e.target.closest?.('[data-go]'); if (g) { for (const d of document.querySelectorAll('dialog[open]')) d.close(); go(g.dataset.go); } const p = e.target.closest?.('#places button'); if (p) go(p.dataset.p); const x = e.target.closest?.('[data-close]'); if (x) x.closest('dialog').close(); if (e.target.matches?.('dialog.sheet[open],#palette[open]') && outside(e)) e.target.close(); });
const outside = (e) => { const r = e.target.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
for (const s of document.querySelectorAll('.split')) { const place = s.closest('[data-place]').dataset.place, b = document.createElement('button'); b.className = 'goback quiet'; b.dataset.go = place; b.textContent = `‹ ${PLACES[place].title}`; s.querySelector('.panes').prepend(b); }
// The list on the left: every row says in a word how things are, so nothing has to be opened to find out.
const stepsHtml = (place, rows) => rows.filter(([v]) => may(v)).map(([v, level, say]) => `<button data-go="${place}/${v}" ${at.view === v ? 'aria-current' : ''}>${level ? mark(level) : '<span class="mark"></span>'}<span><b>${PLACES[place].views[v]}</b><span class="small muted">${say || ''}</span></span></button>`).join('');
document.addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input,textarea,select,[contenteditable]') || document.querySelector('dialog[open]')) return; const p = Object.keys(PLACES)[Number(e.key) - 1]; if (p) go(p); else if (e.key === '/' || e.code === 'Slash') { e.preventDefault(); Find.open(); } });

// ---- always on top: the path of the sound, and whether something is being recorded
const acting = (S) => (S?.alerts || []).filter((a) => a.verdict !== 'normal'), urgentOf = (S) => acting(S).filter((a) => a.level === 'crit' || a.level === 'warn');
const clockOf = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600); return `${h ? `${h}:` : ''}${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
function drawFrame(s) {
  const S = s.systems[0], off = s.watch?.off; $('replay').hidden = !s.replay; if (s.replay) setHtml($('replay'), `<b>Повторение на 22.12</b>${s.replay.frames.map((f, i) => `<button data-i="${i}" aria-pressed="${i === s.replay.at}">${esc(f.label)}</button>`).join('')}<span class="small">${esc(s.replay.frames[s.replay.at].note)}</span>`);
  drawWatch(s); drawRecind(s); if (!S) return;
  setHtml($('strip'), S.chain.map((n) => { const l = off ? 'rest' : n.level, loud = l === 'warn' || l === 'crit'; return `<span class="${l}" title="${esc(n.detail)}">${mark(l)}${esc(n.title)}${loud ? `<em>${esc(n.detail)}</em>` : ''}</span>`; }).join('') + `<span class="sum">${off ? `${mark('rest')}наблюдението е спряно` : S.chain.some((n) => n.level === 'warn' || n.level === 'crit') ? '' : S.level === 'rest' ? `${mark('rest')}всичко е изключено` : S.chain.some((n) => ['r24', 'avb', 'sr', 'usb', 'c32', 'out'].includes(n.id) && n.level === 'unknown') ? `${mark('unknown')}виждам само част от пътя` : `${mark('ok')}пътят е наред до кросоувъра`}</span>`);
  setHtml($('path'), S.chain.map((n, i) => { const next = S.chain[i + 1], b = next && (next.level === 'crit' || next.level === 'unknown' || next.level === 'rest') ? next.level : n.level === 'crit' ? 'crit' : n.level === 'unknown' || n.level === 'rest' ? n.level : 'ok'; return `<div class="hop b-${b}">${mark(n.level)}<b>${esc(n.title)}</b><span class="small muted">${esc(n.detail)}</span></div>`; }).join(''));
  const act = off ? [] : urgentOf(S), wait = (s.changes || []).length, asks = s.questions.filter((q) => !q.answer && q.to !== 'Claude').length;
  badge('live', act.length, act.some((a) => a.level === 'crit'), act.length ? many(act.length, 'нещо иска внимание', 'неща искат внимание') : ''); badge('before', wait, false, wait ? many(wait, 'промяна чака отговор', 'промени чакат отговор') : ''); badge('after', asks, false, asks ? many(asks, 'въпрос чака отговор', 'въпроса чакат отговор') : '');
}
function badge(place, n, crit, say) { const b = $('places').querySelector(`[data-p=${place}]`), i = Object.keys(PLACES).indexOf(place) + 1; setHtml(b.lastElementChild, n ? `${crit ? mark('crit') : ''}<em>${n}</em>` : ''); b.title = say || `Клавиш ${i}`; }
new ResizeObserver(() => document.documentElement.style.setProperty('--frame', `${$('frame').offsetHeight}px`)).observe($('frame')); // what sticks under the frame has to know how high it is
$('strip').onclick = () => { const open = $('pathbox').hidden; $('pathbox').hidden = !open; $('strip').setAttribute('aria-expanded', open); };
// It is a word, not a button: from here nothing starts or stops a recording.
function drawRecind(s) { const R = s.watch?.off ? null : s.rec, D = s.daw, due = !s.watch?.off && s.remind?.due, el = $('recind'); const html = R ? `<i class="recdot"></i>Записва <b class="num" data-clock="${R.since}">${clockOf(Date.now() - R.since)}</b>` : s.watch?.off || s.mode !== 'live' ? '' : due ? `${mark('warn')}Не записва` : D?.state === 'wait' ? '' : 'Не записва'; setHtml(el, html); el.classList.toggle('on', !!R); }
setInterval(() => { for (const b of document.querySelectorAll('[data-clock]')) b.textContent = clockOf(Date.now() - b.dataset.clock); }, 1000);
const NOREC = '<button data-norec="1">Днес няма да записвам</button>', LATER = '<button data-norec="later">След 30 минути</button>';
// Plays and nothing is recorded: seen on every page. The choice "not today" can be taken back under „Записът“.
function drawRemind(s) { const r = s.remind, due = !s.watch?.off && r?.due, el = $('norec'); el.hidden = !due; if (due) setHtml(el, `${mark('warn')}<span><b>Свири се, а не се записва</b> от ${time(due.since)}. ${due.studio ? 'Пусни записа в Studio One.' : 'Studio One не е пуснат.'}</span>${LATER}${NOREC}`); $('rcremind').hidden = !r || !!s.watch?.off; if (r) setHtml($('rcremind'), r.skip ? '<span class="muted">Днес не напомням за запис. Ако пуснеш запис, пак ще внимавам.</span><button data-norec="0">Напомняй ми</button>' : '<span class="muted">Ако се свири повече от минута без запис, ще напомня.</span>' + NOREC); }
document.addEventListener('click', (e) => { const n = e.target.dataset?.norec; if (n === undefined) return; e.target.blur(); post('/api/norec', { on: n === 'later' ? n : n === '1' }).catch(() => {}); });
$('replay').onclick = (e) => { if (e.target.dataset.i) post('/api/frame', { i: +e.target.dataset.i }); };

// ---- the watching can be stopped by the person at this Mac. The last picture stays; only what needs the watching turns grey and says so.
function drawWatch(s) {
  const off = s.watch?.off, mine = s.role === 'owner' && s.mode === 'live'; document.documentElement.classList.toggle('still', !!off); $('watch').hidden = !mine || !!off; $('offbar').hidden = !off;
  if (off) setHtml($('offtext'), `<b>Наблюдението е спряно ${since(off.at)}.</b> Показвам последното познато. Нищо ново не се записва.${mine ? '' : ' Пуска се от Мака.'}`);
  $('watchsay').textContent = s.mode !== 'live' ? 'Това е повторение на стар случай.' : off ? `Спряно ${since(off.at)}. Звукът и пултовете работят както преди.` : `Върви. Само гледам, нищо не променям.${mine ? '' : ' Спира се от Мака.'}`;
  for (const x of document.querySelectorAll('.needs')) x.hidden = !off; for (const b of document.querySelectorAll('[data-watch]')) { b.hidden = !mine || !off; if (!off) b.disabled = false; } for (const b of document.querySelectorAll('button[data-off=""]')) { b.disabled = !!off; b.title = off ? 'Първо пусни наблюдението' : ''; }
  $('toaccess').hidden = s.role !== 'owner'; $('noaccess').hidden = s.role === 'owner'; $('verinfo').textContent = `Версия ${s.v || ''}.`;
}
$('watch').onclick = () => { $('screen').close(); $('stopbox').showModal(); }; $('stopno').onclick = () => $('stopbox').close(); $('stopyes').onclick = () => { $('stopbox').close(); post('/api/watch', { on: false }).catch(() => {}); };
document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-watch]'); if (b) { b.disabled = true; post('/api/watch', { on: true }).catch(() => {}).finally(() => { b.disabled = false; }); } });

// ---- settings
const THEMES = { dark: 'За обикновена стая.', light: 'За дневна светлина.', hall: 'Много тъмен: по-малко светлина в очите и по лицата, докато залата е тъмна.' };
function labels() { const t = prefs.get('theme') || 'dark'; for (const b of $('theme').children) b.setAttribute('aria-pressed', b.dataset.t === t); $('themesay').textContent = THEMES[t]; const on = prefs.get('touch') === 'on'; $('touch').textContent = on ? 'Едри бутони за тъч: включени' : 'Едри бутони за тъч: изключени'; $('touch').setAttribute('aria-pressed', on); }
const redrawCables = () => { if (typeof Patch !== 'undefined' && Patch.data) Patch.draw(); };
$('theme').onclick = (e) => { if (!e.target.dataset.t) return; prefs.set('theme', e.target.dataset.t); applyPrefs(); labels(); redrawCables(); }; $('touch').onclick = () => { prefs.set('touch', prefs.get('touch') === 'on' ? 'off' : 'on'); applyPrefs(); labels(); redrawCables(); }; labels();
$('setopen').onclick = () => $('screen').showModal(); $('modes').onclick = (e) => { if (e.target.dataset.as) location.href = `${e.target.dataset.as}?as=1`; };

// ---- a new version is loaded from here; the window stays open. The server tries it apart first and says if it did not start.
Live.subs.push((s) => { const u = s.update, box = $('verbox'); $('newver').hidden = !u; if (!u) { if (box.open) box.close(); return; } $('newver').textContent = u.busy ? 'Пробвам я…' : 'Нова версия';
  $('vernote').textContent = u.note; $('verhow').textContent = u.kind === 'ui' ? 'Сменя се само екранът. Наблюдението и дневникът не спират.' : u.guarded ? 'Първо я пробвам отделно. Ако тръгне, наблюдението спира за няколко секунди, докато прочете пултовете наново, и дневникът продължава. Ако не тръгне, остава сегашната.' : 'Тази програма е пусната без прозореца, затова не мога да я сменя оттук. Спри я и я пусни пак.';
  $('verbad').textContent = u.error ? `Новата версия не мина пробата, затова продължавам със сегашната. (${u.error})` : u.busy ? 'Пробвам я отделно…' : ''; $('vergo').disabled = !!u.busy || (u.kind !== 'ui' && !u.guarded); });
$('newver').onclick = () => $('verbox').showModal(); $('verno').onclick = () => $('verbox').close(); $('vergo').onclick = () => { $('vergo').disabled = true; post('/api/update', {}).catch(() => {}); };

// ---- the living guide: the rules come from library/guide.md and are fetched again when that file changes. Used by every place.
let G = { key: null, rules: [], books: [] }, gAsked = null; const CARE = { safe: ['ok', 'Безопасно по всяко време'], care: ['warn', 'Внимателно: променя звука'], off: ['rest', 'Само извън служба'], look: ['info', 'Само гледай, не пипай'] };
const pageLinks = (r) => `${r.pages.length || r.links.length ? '<p class="row pg">' : ''}${r.pages.map((p) => { const b = G.books.find((x) => x.id === p.book); const ch = p.topic && b?.topics?.find((x) => x.id === p.topic); return b ? `<button data-book="${esc(p.book)}" data-p="${p.page || ''}" data-topic="${esc(p.topic || '')}" title="${esc(b.title)}">${esc(p.book)}${p.page ? `, стр. ${p.page}` : ch ? `: ${esc(ch.t)}` : ''}</button>` : ''; }).join('')}${r.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.text)}</a>`).join('')}${r.pages.length || r.links.length ? '</p>' : ''}`;
const ruleBody = (r) => `<p class="care">${mark(CARE[r.care][0])}${CARE[r.care][1]}</p><ol>${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>${r.why ? `<p class="muted">${esc(r.why)}</p>` : ''}${pageLinks(r)}`;
const ruleHtml = (r, open, pre = '') => `<details class="rule" data-r="${pre}${esc(r.id)}" ${open ? 'open' : ''}><summary><b>${esc(r.title)}</b></summary><div class="body">${ruleBody(r)}</div></details>`;
const rulesFor = (id) => G.rules.filter((r) => r.alerts.some((p) => (p.endsWith('*') ? id.startsWith(p.slice(0, -1)) : p === id)));
const guideOpen = new Set(); document.addEventListener('toggle', (e) => { const r = e.target.dataset?.r; if (r?.includes('/')) guideOpen[e.target.open ? 'add' : 'delete'](r); }, true); // the list of warnings is drawn again and again: what is open stays open
const fromGuide = (a) => { const R = rulesFor(a.id); return R.length ? `<div class="guide"><h3>От ръководството</h3>${R.map((r) => ruleHtml(r, guideOpen.has(`${a.id}/${r.id}`), `${esc(a.id)}/`)).join('')}</div>` : ''; };
const onGuide = []; async function loadGuide(key) { if (!key) { $('rules').innerHTML = '<p class="muted">Правилата и ръководствата идват с бутона „Нова версия“.</p>'; return; } if (key === G.key || key === gAsked) return; gAsked = key; try { G = await getJson('/api/guide'); onGuide.forEach((f) => f()); } catch {} gAsked = null; }
document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-book]'); if (b) Manual.open(G.books.find((x) => x.id === b.dataset.book), b.dataset.topic || Number(b.dataset.p) || 0); });

// ---- one search for everything: a channel, a person's IEM, a page, a rule. Names are found in both alphabets.
const Find = { items: [], i: 0, more: null,
  acts: () => [['Нива назад във времето', 'графика история запис на нивата', () => { go('live'); lvView('past'); }], ['Нива в три точки', '24R вход след фейдъра', () => { go('live'); lvView('three'); }], ['Темпо от клика', 'bpm удари', () => go('live')], ['Тапнат дилей', 'delay tap времена', () => { go('live'); $('tempomore').open = true; }], ['Чернова на връзките', 'какво би станало ако', () => { go('system/wires'); When.set('draft'); }], ['Как беше свързано', 'история на връзките беше', () => { go('system/wires'); When.set('was'); }], ['Резерв по AVB', 'ако Макът спре', () => { go('system/wires'); When.set('draft'); Draft.preset(); }], ['Сега всичко работи', 'запомни', () => go('before/good')], ['Код за телефон', 'доброволец музикант екип', () => go('system/access')], ['Моите IEM', 'музикант уши in-ear', () => { location.href = '/ears?as=1'; }], ['Страница за доброволци', 'помощник', () => { location.href = '/phone?as=1'; }], ['Екранът в залата', 'телевизор', () => { location.href = '/screen?as=1'; }], ['Настройки', 'тъмен светъл зала тъч режим', () => $('screen').showModal()]],
  open(q = '') { const d = $('palette'); if (!d.open) d.showModal(); $('pq').value = q; $('pq').focus(); this.list(q); },
  list(q) {
    const k = plainName(q), hit = (...t) => t.some((x) => ` ${plainName(x || '')}`.includes(` ${k}`)), num = /^\d+$/.test(k), S = Live.state?.systems[0], out = [], put = (group, title, say, act) => out.push({ group, title, say, act });
    const names = new Set(); for (const t of S?.trace || []) if (t.name && (!k || (num ? t.n === +k || t.stageCh === +k : hit(t.name, t.stageName || t.direct?.name)))) { names.add(t.stageCh || t.direct?.ch); put('Канали', t.name, `канал ${t.n} на 32-ката${t.stageCh ? `, ${t.stageCh} на 24R` : ''}`, () => Card.open(`c32-${t.n}`)); }
    for (const r of Patch.data?.cols.find((c) => c.id === 'r24')?.groups[0].rows || []) if (r.on && r.name && !names.has(r.n) && (!k ? false : num ? r.n === +k : hit(r.name))) put('Канали', r.name, `канал ${r.n} на 24R`, () => Card.open(`r24-${r.n}`));
    for (const e of Patch.data?.ears || []) if (k && (num ? false : hit(e.name, `iem ${e.name}`))) put('IEM', `IEM ${e.name}`, 'кого чува', () => openEar(e.n));
    for (const [p, P] of Object.entries(PLACES)) { if (!k || hit(P.title)) put('Страници', P.title, '', () => go(p)); for (const [v, t] of Object.entries(P.views)) if (may(v) && k && hit(t)) put('Страници', t, P.title, () => go(`${p}/${v}`)); }
    for (const [t, w, act] of this.acts()) if (k && hit(t, ...w.split(' '))) put('Страници', t, '', act);
    if (k) { const R = G.rules.filter((r) => hit(r.title)), ids = new Set(R.map((r) => r.id)); for (const r of [...R, ...(this.more?.q === q ? this.more.rules.filter((r) => !ids.has(r.id)) : [])].slice(0, 6)) put('Правила', r.title, r.group, () => openRule(r.id)); put('Още', `Търси „${q}“ в цялата база`, 'правила, ръководства, бележки', () => { go('system/help'); $('fq').value = q; $('find').requestSubmit(); }); put('Още', `Търси „${q}“ в параметрите`, 'всичко, което пултът казва', () => { go('system/deep'); $('deep').q.value = q; $('deep').requestSubmit(); }); }
    const few = {}; this.items = out.filter((x) => (few[x.group] = (few[x.group] || 0) + 1) <= (x.group === 'Канали' ? (k ? 12 : 40) : 8)); this.i = Math.min(this.i, Math.max(0, this.items.length - 1)); this.draw(); },
  draw() { let g = ''; $('phits').innerHTML = this.items.map((x, i) => { const head = x.group === g ? '' : `<p class="small muted">${x.group}</p>`; g = x.group; return `${head}<button role="option" data-k="${i}" aria-selected="${i === this.i}"><b>${esc(x.title)}</b><span class="small muted">${esc(x.say)}</span></button>`; }).join('') || '<p class="muted">Нищо не намерих.</p>'; $('phits').querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); },
  run(i) { const x = this.items[i]; if (!x) return; $('palette').close(); x.act(); } };
$('findopen').onclick = () => Find.open(); let findTimer; $('pq').oninput = () => { Find.i = 0; const q = $('pq').value.trim(); Find.list(q); clearTimeout(findTimer); if (q.length > 2) findTimer = setTimeout(async () => { try { const r = await getJson('/api/search?q=' + encodeURIComponent(q)); Find.more = { q, rules: (r.rules || []).map((id) => G.rules.find((x) => x.id === id)).filter(Boolean) }; if ($('pq').value.trim() === q) Find.list(q); } catch {} }, 220); };
$('pq').onkeydown = (e) => { const n = Find.items.length; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) Find.i = (Find.i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; Find.draw(); } else if (e.key === 'Enter') { e.preventDefault(); Find.run(Find.i); } }; $('phits').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) Find.run(+b.dataset.k); };

Live.subs.push(drawFrame, drawRemind, (s) => loadGuide(s.guideKey)); let role = null; Live.subs.push((s) => { if (s.role !== role) { role = s.role; if (!$('content').dataset.on) { $('content').dataset.on = 1; show(location.hash.slice(1) || 'live'); } else show(`${at.place}${at.asked ? `/${at.view}` : ''}`); } });
