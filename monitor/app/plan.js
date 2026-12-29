// plan.js: the diagram of the devices, one level above the single channels. Every device is a box. Going to the programs is one lane, coming back is another,
// so channels 1-24 there and channels 1-24 back are never the same line. Only draws what lib/plan.mjs has put together; nothing can be changed here.
const Plan = {
  data: null, pick: null,
  mount(say, box) { this.say = say; this.box = box; new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== this.w) this.draw(); }).observe(box); box.onclick = (e) => { const r = e.target.closest('[data-row]'); this.pick = r && this.pick !== r.dataset.row ? r.dataset.row : null; this.light(); }; document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.pick && box.clientWidth) { this.pick = null; this.light(); } }); },
  set(plan, state) { this.data = plan; this.state = state; if (this.pick && !plan?.boxes.some((b) => b.rows.some((r) => r.id === this.pick))) this.pick = null; this.draw(); },
  // A lane goes to the right when it carries sound towards the programs: the output of a console, the input of everything else.
  right(box, side) { return this.data.heads ? side === 'out' : (box.col === 0) === (side === 'out'); }, // another building (lib/roads.mjs) has its own columns: what enters stands before what leaves
  kindOf: (r) => r.kindName || { avb: 'AVB', usb: 'USB', mac: 'iMac' }[r.kind], joined(b) { return !this.data.heads && b.id.startsWith('agg'); },
  rowHtml(b, r) { const span = r.from ? (r.from === r.to ? r.from : `${r.from}–${r.to}`) : this.data.heads ? '' : '–', T = this.kindOf(r), joined = this.joined(b); return `<button class="pl-row ${r.kind} ${r.free ? 'free' : ''}" data-row="${r.id}" aria-pressed="false"><b>${joined ? '' : `${T} `}${span}</b><span>${joined ? '= ' : ''}${esc(r.note || '')}</span></button>`; },
  draw() {
    const P = this.data, box = this.box; if (!P || !box?.clientWidth) return; this.w = box.clientWidth; const cols = (P.heads || [0, 1, 2, 3]).map((_, c) => P.boxes.filter((b) => b.col === c)), HEAD = P.heads || ['Consoles', 'iMac: the two connections', 'iMac: joined into one', 'Programs'];
    const part = (b, side) => { const rows = b.rows.filter((r) => r.side === side), to = this.right(b, side); return rows.length ? P.heads ? rows.map((r) => this.rowHtml(b, r)).join('') : `<p class="pl-lane ${to ? 'to' : 'fro'}">${to ? `${side === 'in' ? 'Input' : 'Output'} →` : `← ${side === 'in' ? 'Input' : 'Output'}`}</p>${rows.map((r) => this.rowHtml(b, r)).join('')}` : ''; };
    box.innerHTML = `<div class="pl-body" ${P.heads ? `style="grid-template-columns:repeat(${cols.length},minmax(170px,300px))"` : ''}><svg aria-hidden="true"></svg>${cols.map((list, c) => `<div class="pl-col"><h3>${HEAD[c]}</h3>${list.map((b) => { const off = b.off || this.state?.(b.id) || ''; return `<section class="pl-box ${off ? 'old' : ''}"><h4>${esc(b.title)}${off ? ` <small>${esc(off)}</small>` : ''}</h4>${b.sub ? `<p class="pl-sub">${esc(b.sub)}</p>` : ''}${c || P.heads ? part(b, 'in') + part(b, 'out') : part(b, 'out') + part(b, 'in')}</section>`; }).join('') || '<p class="muted small">not read yet</p>'}</div>`).join('')}</div>`;
    this.wire(); this.light();
  },
  dead(l) { const B = !this.data.heads && Patch.data?.broken; return !!B && ((B.usb && l.kind === 'usb') || (B.avb && l.kind === 'avb' && /^mavb\.in|^agg|^sr\.in|^song\.in/.test(l.b))); },
  wire() {
    const P = this.data, body = this.box.firstElementChild, svg = body.querySelector('svg'), O = body.getBoundingClientRect(), at = {}; for (const el of body.querySelectorAll('[data-row]')) { const r = el.getBoundingClientRect(); at[el.dataset.row] = { l: r.left - O.left, r: r.right - O.left, y: r.top - O.top + r.height / 2, el }; }
    const colOf = Object.fromEntries(P.boxes.flatMap((b) => b.rows.map((r) => [r.id, b.col]))), tip = (x, y, d) => `<path class="tip" d="M${x} ${y}l${-9 * d} -5.5v11z"/>`; let left = 0;
    svg.setAttribute('width', body.scrollWidth); svg.setAttribute('height', body.scrollHeight);
    svg.innerHTML = P.lines.map((l, i) => { const a = at[l.a], b = at[l.b], ca = colOf[l.a], cb = colOf[l.b]; if (!a || !b) return ''; let d, t;
      if (l.turn) { const x = Math.max(a.r, b.r), w = 34; d = `M${a.r} ${a.y}C${x + w} ${a.y} ${x + w} ${b.y} ${b.r + 8} ${b.y}`; t = tip(b.r + 1, b.y, -1); }
      else if (ca === cb) { const w = 34 + 13 * left++; d = `M${a.l} ${a.y}C${a.l - w} ${a.y} ${b.l - w} ${b.y} ${b.l - 8} ${b.y}`; t = tip(b.l - 1, b.y, 1); }
      else if (cb > ca) { const m = (a.r + b.l) / 2; d = `M${a.r} ${a.y}C${m} ${a.y} ${m} ${b.y} ${b.l - 8} ${b.y}`; t = tip(b.l - 1, b.y, 1); }
      else { const m = (a.l + b.r) / 2; d = `M${a.l} ${a.y}C${m} ${a.y} ${m} ${b.y} ${b.r + 8} ${b.y}`; t = tip(b.r + 1, b.y, -1); }
      return `<g class="pl-line ${l.kind} ${l.n === 0 ? 'idle' : ''} ${this.dead(l) ? 'dead' : ''}" data-i="${i}"><path class="halo" d="${d}"/><path class="core" d="${d}"/>${t}</g>`; }).join('');
  },
  // Everything before and after one lane, step by step. What nobody uses is lit only when it was chosen itself. A console ends the way: what it does with the sound inside is shown in “Cables”.
  way(id) { const L = this.data.lines, free = L.every((l) => (l.a !== id && l.b !== id) || l.n === 0), on = new Set(), steps = new Map([[id, 0]]); for (const [from, to, d] of [['a', 'b', 1], ['b', 'a', -1]]) { let now = [id]; for (let k = 1; now.length && k < 12; k++) { const next = []; L.forEach((l, i) => { if (!now.includes(l[from]) || (l.n === 0 && !free)) return; on.add(i); if (!steps.has(l[to])) { steps.set(l[to], d * k); next.push(l[to]); } }); now = next; } } return { on, steps }; },
  light() {
    const body = this.box?.firstElementChild; if (!body || !this.data) return; const w = this.pick ? this.way(this.pick) : null; body.classList.toggle('picked', !!w); for (const g of body.querySelectorAll('.pl-line')) g.classList.toggle('on', !!w?.on.has(+g.dataset.i)); for (const r of body.querySelectorAll('[data-row]')) { r.classList.toggle('on', !!w?.steps.has(r.dataset.row)); r.setAttribute('aria-pressed', r.dataset.row === this.pick); }
    const warn = (this.data.warn || []).map((x) => `<p>${mark('warn')} ${esc(x)}</p>`).join(''); if (!w && this.data.heads) { this.say.innerHTML = `${warn}<p class="muted small">Every connection of the building. A dotted one is a spare. Press one to light everything before and after it.</p>`; return; } if (!w) { this.say.innerHTML = `${warn}<p class="pl-key"><i class="avb"></i>AVB, the network &nbsp; <i class="usb"></i>USB cable &nbsp; <i class="idle"></i>connected, but nobody uses it now. <span class="muted">There and back are separate lanes. Press a lane to light its path.</span></p>`; return; }
    const find = (id) => { for (const b of this.data.boxes) { const r = b.rows.find((x) => x.id === id); if (r) return [b, r]; } }, by = new Map(); for (const [id, k] of w.steps) by.set(k, [...(by.get(k) || []), id]);
    const NAME = (b) => (b.col === 1 ? `iMac ${b.title}` : b.title), text = [...by.keys()].sort((x, y) => x - y).map((k) => by.get(k).map((id) => { const [b, r] = find(id); return `${esc(NAME(b))} ${r.side === 'in' ? 'input' : 'output'} <b>${this.joined(b) ? '' : `${this.kindOf(r)} `}${r.from === r.to ? r.from || '–' : `${r.from}–${r.to}`}</b>`; }).join(' and ')).join(' <span class="muted">→</span> '); this.say.innerHTML = `${warn}<p>${text}</p>`;
  },
};
