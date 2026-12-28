// note.js: a page of our own notes, opened from the problem that points to it. Read-only. The server gives only the few files that a problem may name.
const Note = {
  open(f) { const el = $('note'); setHtml(el, `<div class="sheethead"><h2 id="notename">${esc(NOTE[f] || 'Бележка')}</h2><button class="quiet" data-close>Затвори</button></div><p class="muted">Чета…</p>`); if (!el.open) el.showModal(); el.scrollTop = 0;
    getJson('/api/note?f=' + encodeURIComponent(f)).then((r) => setHtml(el, `<div class="sheethead"><h2 id="notename">${esc(NOTE[f] || 'Бележка')}</h2><button class="quiet" data-close>Затвори</button></div><div class="md">${noteHtml(r.text)}</div><p class="muted small mt">От нашите бележки: ${esc(f)}. Само за четене.</p>`), () => setHtml(el, '<div class="sheethead"><h2 id="notename">Бележка</h2><button class="quiet" data-close>Затвори</button></div><p>Не мога да я прочета сега.</p>')); } };
// The little of Markdown that our notes use. Everything is escaped first, so a note can never bring its own HTML.
const noteLine = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
function noteHtml(text) {
  const out = [], L = String(text).split('\n'); let i = 0, para = []; const flush = () => { if (para.length) out.push(`<p>${noteLine(para.join(' '))}</p>`); para = []; };
  while (i < L.length) { const s = L[i], t = s.trim(), h = /^(#{1,4})\s+(.*)$/.exec(t), item = /^(?:[-*]|\d+\.)\s+/;
    if (t.startsWith('```')) { flush(); const code = []; for (i++; i < L.length && !L[i].trim().startsWith('```'); i++) code.push(L[i]); i++; out.push(`<pre>${esc(code.join('\n'))}</pre>`); continue; }
    if (h) { flush(); if (h[1].length > 1 || out.length) out.push(`<h3>${noteLine(h[2])}</h3>`); i++; continue; }
    if (t.startsWith('|')) { flush(); const rows = []; for (; i < L.length && L[i].trim().startsWith('|'); i++) rows.push(L[i].trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim())); const body = rows.filter((r) => !r.every((x) => /^:?-+:?$/.test(x))); out.push(`<div class="scroll"><table>${body.map((r, k) => `<tr>${r.map((x) => (k ? `<td>${noteLine(x)}</td>` : `<th>${noteLine(x)}</th>`)).join('')}</tr>`).join('')}</table></div>`); continue; }
    if (item.test(t)) { flush(); const tag = /^\d/.test(t) ? 'ol' : 'ul', items = []; for (; i < L.length && L[i].trim(); i++) { const x = L[i].trim(); if (/^#|^\||^```/.test(x)) break; if (item.test(x)) items.push(x.replace(item, '')); else if (items.length) items[items.length - 1] += ` ${x}`; } out.push(`<${tag}>${items.map((x) => `<li>${noteLine(x)}</li>`).join('')}</${tag}>`); continue; }
    if (!t) flush(); else para.push(t); i++; }
  flush(); return out.join('');
}
