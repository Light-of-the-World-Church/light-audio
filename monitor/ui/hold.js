// hold.js: a button that acts only when it is held, and says "done" only after the device has confirmed.
// In this version nothing is sent: the confirmation is simulated and the screen says so.
const HOLD_MS = 700, WAIT_MS = 3000;
function holdButton(b, act) {
  let t = null; const note = b.querySelector('.state'), idle = note.textContent;
  const say = (s, cls) => { note.textContent = s; b.dataset.s = cls; };
  const down = (e) => { if (e.type === 'keydown' && (e.repeat || (e.key !== ' ' && e.key !== 'Enter'))) return; if (e.type === 'keydown') e.preventDefault(); if (b.disabled || b.dataset.s === 'wait') return; b.dataset.s = 'hold'; clearTimeout(t); t = setTimeout(async () => { t = null; say('Изпращам…', 'wait');
    try { await Promise.race([act(), new Promise((_, no) => setTimeout(() => no(new Error('late')), WAIT_MS))]); if (!Live.fresh) throw new Error('lost'); document.querySelectorAll(`[data-group="${b.dataset.group}"]`).forEach((x) => x !== b && x.dataset.group && (x.dataset.s = '', x.querySelector('.state').textContent = x.dataset.idle)); say('Потвърдено (макет)', 'done'); }
    catch { say('Не е потвърдено. Командата е отказана.', 'fail'); } }, HOLD_MS); };
  const up = () => { if (t) { clearTimeout(t); t = null; say(idle, ''); note.textContent = 'Задръж по-дълго'; setTimeout(() => { if (!b.dataset.s) note.textContent = idle; }, 1500); } };
  b.dataset.idle = idle; b.addEventListener('pointerdown', down); b.addEventListener('keydown', down); for (const x of ['pointerup', 'pointerleave', 'pointercancel', 'keyup']) b.addEventListener(x, up); b.addEventListener('contextmenu', (e) => e.preventDefault());
}
const pretend = () => new Promise((ok) => setTimeout(ok, 700)); // here the real program will wait for the console's own answer
