// talk.mjs: the talkback of the console and the hours of the services. At a rehearsal people speak through it all the time and that is right; during a service it must not reach the hall.
// Learned on 2027-01-01: at 04:55 somebody held the Talk button while it was sent to the Main, and it was the loudest thing in the hall for hours. Nobody was told.
// Whether it is a service is known only by the clock: site.json, "services". Without that list nothing is ever said.
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const minutes = (s) => { const m = /^(\d{1,2}):(\d\d)$/.exec(s ?? ''); return m && +m[1] <= 24 && +m[2] < 60 && +m[1] * 60 + +m[2] <= 1440 ? +m[1] * 60 + +m[2] : null; };
const dateOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// [{ day: "sunday", from: "10:00", to: "12:00" }, { date: "2027-12-31", from: "22:30", to: "06:30" }] -> only what can be understood; `bad` counts the rest. An end before the beginning is on the next day.
export function servicesOf(list) {
  const good = [], all = Array.isArray(list) ? list : []; for (const s of all) { const from = minutes(s?.from), to = minutes(s?.to), day = DAYS.indexOf(String(s?.day ?? '').toLowerCase()), date = /^\d{4}-\d\d-\d\d$/.test(s?.date ?? '') ? s.date : null; if (from === null || to === null || from === to || (day < 0 && !date)) continue; good.push({ ...(date ? { date } : { day }), from, to }); }
  return { list: good, bad: all.length - good.length };
}
// The service that goes on at this moment, or null.
export function serviceAt(list, t) {
  const d = new Date(t), now = d.getHours() * 60 + d.getMinutes(), before = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1), on = (s, x) => (s.date ? s.date === dateOf(x) : s.day === x.getDay());
  return list.find((s) => (s.to > s.from ? on(s, d) && now >= s.from && now < s.to : (on(s, d) && now >= s.from) || (on(s, before) && now < s.to))) || null;
}

// The service that goes on now or comes next, with its beginning and end as moments. Looks a week ahead. null = nobody wrote the hours.
export function nextService(list, t) {
  const d = new Date(t), at = (x, min) => +new Date(x.getFullYear(), x.getMonth(), x.getDate(), 0, min); let best = null;
  for (let i = -1; i <= 7; i++) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i); for (const s of list) { if (s.date ? s.date !== dateOf(x) : s.day !== x.getDay()) continue; const start = at(x, s.from), end = at(x, s.to > s.from ? s.to : s.to + 1440); if (end > t && (!best || start < best.start)) best = { start, end }; } }
  return best;
}

// What the talkback of a console does now: open, and by which roads it goes to the Main. null = the console does not tell.
// It can go there straight or through a group; a group that is muted, or a send that is closed, lets nothing through.
export function talkOf(flat, { aux = [], sub = [], main = null }) {
  const v = (k) => flat.get(`talkback/ch1/${k}`)?.value, yes = (k) => v(k) === true || v(k) === 1; if (v('mute') === undefined) return null;
  const roads = [...(yes('lr') ? ['Main'] : []), ...sub.filter((g) => g.toMain && !g.mute && yes(`sub${g.n}`)).map((g) => g.name), ...aux.filter((g) => g.group && g.toMain && !g.mute && yes(`assign_aux${g.n}`) && v(`aux${g.n}`) >= 0.05).map((g) => g.name)];
  return { open: !yes('mute'), roads, hall: !yes('mute') && roads.length > 0 && v('volume') !== 0 && !main?.mute && main?.fader !== 0 };
}

// A press lasts a second or two, and then people ask what it was. So it stays for a while after the button is let go, and pressing again does not begin a new story.
export class TalkWatch {
  constructor(services, hold = 60000) { Object.assign(this, { services, hold }); this.clear(); }
  clear() { this.now = null; }
  update(talk, t = Date.now()) {
    const on = !!talk?.hall && !!serviceAt(this.services, t), w = this.now;
    if (on) { if (!w) this.now = { since: t, from: t, times: 1, open: true, last: t, roads: talk.roads }; else { if (!w.open) { w.times++; w.from = t; w.open = true; } w.last = t; } } else if (w) { if (w.open) { w.open = false; w.last = t; } else if (t - w.last > this.hold) this.now = null; }
    return this.now && { ...this.now };
  }
}
