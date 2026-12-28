// sound.mjs: the "sound" system. Takes what the collectors read and says: what works, what does not, where, why, what to try.
// Pure functions: no network, no files, no writes. Other systems (video, lights) can be added as sibling modules
// that return the same shape: { id, title, level, headline, chain, alerts }.

const AVB_STREAMS_EXPECTED = 3; // three 8-channel streams from the 24R to the Mac
const LEVEL = { crit: 3, warn: 2, info: 1 };
const NAME = { analog: 'аналог', avb: 'AVB', usb: 'USB', sd: 'SD карта' };

// What the 32 puts on an AVB number: a socket (the channel plays its socket, or its Digital Send Source is Analog), or the digital sound it already plays.
export function sentBy(c32, avb) { const c = c32?.channels[(c32.avbSend[avb] || 0) - 1]; return c ? { ch: c.n, socket: c.send === 'analog' || c.src === 'analog' ? c.analog : 0, special: c.send === 'analog' && c.src !== 'analog' } : null; }

export function traceChannels(c32, r24, sr) {
  if (!c32) return [];
  const byUsb = {};
  for (const r of sr?.racks || []) for (const o of r.out) if (o.usb) byUsb[o.usb] = { rack: r, leg: o.leg };
  const stage = (avb) => { if (!avb || !r24) return null; const n = r24.avbSend[avb]; return n >= 1 && n <= 32 ? { ch: n, name: r24.channels[n - 1]?.name || '' } : null; };
  // Where the sound physically enters: a socket on the 24R, or a socket on the 32 that travels to the 24R over AVB first.
  const origin = (ch) => { const s = r24?.channels[ch - 1]; if (!s) return null; if (s.src === "analog") return { dev: "24R", input: s.analog }; if (s.src === "avb") { const from = sentBy(c32, s.avb); return !from ? null : from.socket ? { dev: "32-ката", input: from.socket, via: s.avb } : { dev: "32-ката, канал", input: from.ch, via: s.avb, back: true }; } return null; };
  return c32.channels.map((c) => {
    const t = { n: c.n, name: c.name, mute: c.mute, fader: c.fader, src: c.src, input: c[c.src], phantom: c.phantom, problem: null, backup: 'none' };
    t.active = !c.mute && (c.fader ?? 0) > 0;
    if (c.src === 'usb' && sr && !sr.error) {
      const hit = byUsb[c.usb];
      if (!hit) t.problem = `Никой рак не изпраща на USB ${c.usb}`;
      else {
        t.rack = hit.rack.rack; t.rackName = hit.rack.name; t.plugins = hit.rack.plugins.filter((p) => !p.off).length;
        const inp = hit.rack.in.find((x) => x.leg === hit.leg) || hit.rack.in[0];
        if (!inp) t.problem = `Рак ${hit.rack.rack} „${hit.rack.name}“ няма вход`;
        else if (inp.avb) {
          t.avbNeeded = inp.avb;
          const s = stage(inp.avb);
          if (s) { t.stageCh = s.ch; t.stageName = s.name; t.origin = origin(s.ch); if (r24 && !t.origin) t.problem = `Канал ${s.ch} на 24R няма вход`; } else if (r24) t.problem = `24R не изпраща нищо на AVB ${inp.avb}`;
          if (r24) { const now = stage(c.avb); t.backupNow = c.avb; t.backupName = now?.name || null; t.backup = !now ? 'empty' : s && now.ch === s.ch ? 'ok' : 'wrong'; }
        }
      }
    }
    // Taken straight from the network, past the Mac: shown with its own field, because it has no rack and no reserve.
    if (c.src === 'avb') { const s = stage(c.avb); if (s) t.direct = { ...s, origin: origin(s.ch) }; }
    return t;
  });
}

import { loopSpan } from './daw.mjs';
export function assess({ c32, r24, mac = {}, sr, unusual = [], expectConsoles = true, flow = null, changes = [], loops = [], rec = null, unrecorded = null, daw = null, dropped = null, unwritten = null }) {
  const A = [];
  const add = (a) => A.push({ sure: 'сигурно', steps: [], ...a });
  const dev = (n) => mac.devices?.find((d) => d.name === n);
  const running = mac.procs ? mac.procs.superrack !== null : null;
  const trace = traceChannels(c32, r24, sr);
  const usbCount = c32 ? c32.channels.filter((c) => c.src === 'usb').length : null;
  const resting = running === false && !c32 && !r24;

  // --- AVB: 24R -> Mac
  const live = mac.streams?.filter((s) => s.streaming).length;
  const avbErr = mac.avbErrors?.lines > 0;
  if (!resting && avbErr) add({ id: 'avb-errors', level: 'crit', title: 'AVB от 24R към Мака се чупи', where: '24R → AVB → Мак',
    why: 'Макът отчита грешка по AVB потоците. Така беше на 22.12, когато нямаше звук по колоните.', evidence: `${mac.avbErrors.lines} съобщения за грешка за 2 секунди`,
    steps: ['Отвори AVB Configuration → ATDECC Controller и виж отметките за потоците от 24R.', 'Гледай входните метри в SuperRack: ако мълчат, проблемът е тук.'], kb: 'knowledge/emergency-no-sound.md' });
  if (!resting && mac.streams && live < AVB_STREAMS_EXPECTED) add({ id: 'avb-streams', level: 'crit', title: `Към Мака идват ${live} от ${AVB_STREAMS_EXPECTED} AVB потока`, where: '24R → AVB → Мак',
    why: 'Всеки поток носи 8 канала. Липсващият поток заглушава своите канали в SuperRack и на 32-ката.', evidence: mac.streams.map((s) => `${s.id.slice(-1)}: ${s.streaming ? 'върви' : 'спрял'}`).join(', ') || 'няма потоци',
    steps: ['Провери дали 24R е включена и свързана към суича.', 'Виж отметките в AVB Configuration → ATDECC Controller.'], kb: 'knowledge/emergency-no-sound.md' });

  // --- Mac: aggregate device, USB, SuperRack
  if (mac.devices && !resting) {
    if (!dev('StudioLive 32')) add({ id: 'usb-missing', level: 'crit', title: 'Макът не вижда 32-ката по USB', where: 'Мак → USB → 32-ката', why: 'Обработеният звук се връща към 32-ката точно по този кабел.', evidence: 'Няма „StudioLive 32“ сред аудио устройствата', steps: c32 ? ['32-ката е включена и отговаря. Провери USB кабела между нея и Мака.', 'Ако кабелът е на място, връзката може да е увиснала. Връща я рестарт на 32-ката, но той спира целия звук: първо спри усилвателите и кажи на хората.'] : ['Провери дали 32-ката е включена и USB кабелът е на място.'], simple: 'Провери дали USB кабелът между 32-ката и Мака е на място.', kb: 'knowledge/emergency-no-sound.md' });
    if (!dev('SR3')) add({ id: 'sr3-missing', level: 'crit', title: 'Агрегатното устройство SR3 липсва', where: 'Мак, Audio MIDI Setup', why: 'SuperRack приема и изпраща звука през SR3.', evidence: 'Няма „SR3“ сред аудио устройствата', steps: ['Отвори Audio MIDI Setup и само погледни дали SR3 е в списъка.'], kb: 'system/mac-audio.md' });
    const off = ['SR3', 'StudioLive 32', 'Audio iMac:Ethernet'].map(dev).filter((d) => d && d.rate !== 48000);
    if (off.length) add({ id: 'rate', level: 'crit', title: 'Различна честота на звука', where: 'Мак', why: 'Всичко по пътя работи на 48 kHz. Друга стойност спира звука или го накъсва.', evidence: off.map((d) => `${d.name}: ${d.rate} Hz`).join(', '), steps: ['Виж честотата в Audio MIDI Setup.'], kb: 'system/mac-audio.md' });
  }
  if (running === false && c32 && usbCount) add({ id: 'superrack-off', level: 'crit', title: 'SuperRack не работи', where: 'Мак', why: `${usbCount} канала на 32-ката чакат звук от SuperRack.`, evidence: 'Програмата не е пусната', steps: ['Пусни SuperRack Performer и изчакай сесията да се зареди.'], kb: 'system/mac-audio.md' });

  if (unrecorded) add({ id: 'not-recording', level: 'warn', title: 'Свири се, а не се записва', where: 'Studio One, запис', why: 'После няма да има писти от това, което се свири сега.', evidence: `${unrecorded.studio ? 'Studio One е пуснат, но никой файл не расте' : 'Studio One не е пуснат'}. Свирят: ${unrecorded.names.join(', ')}`, steps: [unrecorded.studio ? 'Пусни записа в Studio One.' : 'Отвори песента в Studio One и пусни записа.', 'Ако днес няма да се записва, натисни „Днес няма да записвам“.'] });
  if (dropped) add({ id: 'rec-dropped', level: 'warn', title: 'Studio One изчезна, докато записваше', where: 'Studio One, запис', why: 'Програмата се е затворила или сринала и записът е прекъснат.', evidence: `Записваше от ${new Date(dropped.since).toLocaleTimeString('bg', { hour: '2-digit', minute: '2-digit' })} до ${new Date(dropped.at).toLocaleTimeString('bg', { hour: '2-digit', minute: '2-digit' })}`, steps: ['Отвори пак песента в Studio One.', 'Ако предложи автоматично запазения вариант, приеми го.', 'Пусни записа отново.'] });
  if (daw?.recording && daw.loop) add({ id: 'rec-loop', level: 'warn', title: 'Записва се с включено повтаряне (loop)', where: 'Studio One, запис', why: 'Щом стигне края на повтарянето, Studio One се връща в началото му и записът може да стане на парчета.', evidence: `Повтарянето е ${loopSpan(daw.loop) || 'включено'}`, sure: 'вероятно', steps: ['Ако още не е почнало важното: спри, изключи Loop и пусни записа пак.', 'Ако вече върви: не го спирай сам, провери дали записът е минал края на повтарянето.'] });
  if (daw?.recording && !daw.armed) add({ id: 'rec-none', level: 'warn', title: 'Записва се, но нито една писта не е готова', where: 'Studio One, запис', why: 'Няма да остане нищо от това, което се свири.', evidence: `0 от ${daw.tracks} писти`, steps: ['Включи червените бутони на пистите в Studio One.'] });
  for (const x of rec?.apart || []) add({ id: `rec-apart-${x.n}`, level: 'warn', title: `Пистата „${x.name}“ е тиха, а звукът свири`, where: 'Studio One, запис', why: 'Пистата взима друг канал. Записът ще остане без този звук.', evidence: `„${x.name}“ свири на ${x.con === 'r24' ? '24R' : '32-ката'}, канал ${x.ch}, но входът на писта ${x.n} е друг и мълчи от поне 20 секунди`, steps: ['Виж входа на пистата в Studio One.', 'Не спирай записа на другите писти заради това.'] });
  for (const x of rec?.gone || []) add({ id: `rec-gone-${x.n}`, level: 'warn', title: `Пистата „${x.name}“ спря да се записва`, where: 'Studio One, запис', why: 'Файлът ѝ не расте от 2 минути, а другите растат.', evidence: `писта ${x.n}`, steps: ['Виж дали червеният бутон на пистата свети.'] });
  for (const l of loops) add({ id: `loop-${l.ids.join('.')}`, level: 'warn', title: 'Звукът се връща в себе си', where: 'Връзки, затворен кръг', why: 'Каналът чува собствения си изход. Щом се отвори, може да започне да вие.', evidence: l.text, steps: ['Виж кръга във „Връзки“.', 'Ако е нарочно, пусни в него само чистия вход: на канала Digital Send Source да е Analog.'] });
  // --- Consoles
  if (expectConsoles && !resting) for (const [m, id, name] of [[c32, 'c32', '32-ката'], [r24, 'r24', '24R']]) if (!m) add({ id: `offline-${id}`, level: 'warn', title: `Нямам връзка с ${name}`, where: 'Контролната мрежа', why: id === 'r24' ? 'През 24R звукът влиза и през нея излиза към колоните. Ако е изключена, няма звук. Ако само мрежата не я вижда, звукът може да работи.' : 'Не мога да чета настройките. Звукът може да си върви, връзката е само за наблюдение.', evidence: 'Пултът не отговаря', sure: 'сигурно', steps: ['Ако пултът е изключен, това е нормално.'], kb: 'system/devices.md' });
  for (const [m, name] of [[c32, '32-ката'], [r24, '24R']]) if (m && m.clock !== undefined && m.clock !== 1) add({ id: `clock-${m.id}`, level: 'warn', title: `${name} няма стабилен AVB часовник`, where: `${name}, AVB часовник`, why: 'Без общ часовник AVB звукът пука или спира. Около минута след рестарт това е нормално.', evidence: `Състояние ${m.clock} вместо 1`, sure: 'вероятно', steps: ['Изчакай минута. Ако остане така, виж кой е „Internal“ в Network Clock. Само гледай.'], kb: 'knowledge/presonus-series3-avb.md' });
  if (c32?.sip) add({ id: 'sip', level: 'crit', title: 'Solo in Place е включен', where: '32-ката, Solo', why: 'В този режим натиснат Solo спира всички други канали и в колоните, не само в слушалките.', evidence: 'Solo in Place = включен', steps: ['Не натискай Solo на никой канал.', 'Изключи „Solo in Place“ в екрана Monitor на 32-ката.'] });
  if (c32?.main?.mute) add({ id: 'main-mute', level: 'crit', title: 'Main на 32-ката е на mute', where: '32-ката, Main', why: 'Нищо не стига до колоните.', evidence: 'mute = включен', steps: ['Махни mute от Main, ако не е нарочно.'] });
  // --- The way out: Main of the 32 -> AVB -> Main of the 24R -> crossover
  if (r24?.main?.mute) add({ id: 'r24-main-mute', level: 'crit', title: 'Main на 24R е на mute', where: '24R, Main', why: 'Готовият звук от 32-ката излиза към кросоувъра точно оттук.', evidence: 'mute = включен', steps: ['Махни mute от Main на 24R, ако не е нарочно. Преди това свали нивото.'] });
  if (c32 && r24?.main && !mainLink(c32, r24)) add({ id: 'r24-main-source', level: 'crit', title: '24R не взима Main от 32-ката', where: '32-ката → AVB → 24R, Main', why: 'Към кросоувъра би излязло нещо друго или нищо.', evidence: r24.main.external ? `24R чете AVB ${r24.main.avbIn.join('/')}` : 'Main на 24R е на собствения си микс', steps: ['Не го пипай, докато усилвателите работят. Повикай човек от звука.'] });
  if (flow?.mainLost) add({ id: 'main-lost', level: 'warn', title: 'Main на 32-ката свири, но на 24R е тихо', where: '32-ката → AVB → 24R', why: 'Звукът към колоните минава оттук.', evidence: 'Сигнал в Main на 32-ката, тишина в Main на 24R', sure: 'предположение: метърът на 24R още не е проверен', steps: ['Чува ли се в залата? Ако да, отбележи „нормално е“, за да се науча.'] });
  const groups = c32 ? [...c32.aux.filter((a) => /sub ?g|drms|acc/i.test(a.name)), ...c32.sub] : [];
  // Learned from the person on 2026-12-23: during a sermon the groups are muted together on purpose, so that nothing surprises the hall. Said once, not once per group.
  const still = groups.filter((x) => x.mute && x.name), sermon = still.length >= 3 && !c32.main?.mute;
  if (sermon) add({ id: 'sermon', level: 'info', title: 'Режим проповед', where: '32-ката, групи', why: 'Няколко групи са спрени заедно. Ако започне да се свири, докато са спрени, ще кажа.', evidence: `На mute: ${[...new Set(still.map((x) => x.name))].join(', ')}`, steps: ['Преди песен махни mute от групите.'] });
  for (const g of sermon ? [] : still) add({ id: `group-${g.path}`, level: 'warn', title: `Групата „${g.name}“ е на mute`, where: `32-ката, ${g.name}`, why: 'Всички канали в нея мълчат в колоните.', evidence: 'mute = включен', steps: ['Провери дали е нарочно.'] });
  const fx = c32 ? c32.fxbus.filter((f) => f.mute && c32.fxreturn.some((r) => !r.mute && r.name === f.name)) : [];
  if (fx.length && !sermon) add({ id: 'fx-mute', level: 'warn', title: `Ефектите не се чуват: ${fx.map((f) => f.name).join(', ')}`, where: '32-ката, FX', why: 'Връщането на ефекта е отворено, а изпращането към него е на mute.', evidence: fx.map((f) => `${f.name}: mute`).join(', '), steps: ['Ако искаш delay и reverb по вокалите, махни mute от FX.', 'Ако е нарочно, натисни „Нормално е“.'], ask: 'Нарочно ли са на mute ефектите за вокалите?' });

  // --- Levels: a voice in a closed microphone, a band in a muted group, left and right apart
  for (const v of flow?.voices || []) add({ id: `closed-${v.n}`, level: 'warn', title: `Говори се в изключен микрофон: ${v.name}`, where: `32-ката, канал ${v.n}`, why: 'На 24R има силен сигнал, а в залата този глас не се чува.', evidence: v.why, sure: 'вероятно', steps: ['Ако този човек трябва да се чува, отвори канала.'] });
  for (const g of flow?.bands || []) add({ id: `band-${g.name}`, level: 'warn', title: `Свири се, а групата „${g.name}“ е на mute`, where: `32-ката, ${g.name}`, why: 'Каналите свирят, но не стигат до Main.', evidence: g.who.slice(0, 5).join(', '), sure: 'вероятно', steps: ['Махни mute от групата, ако песента е започнала.'] });
  for (const p of flow?.apart || []) add({ id: `stereo-${p.id}`, level: 'warn', title: `${p.name}: ${p.off > 0 ? 'лявото' : 'дясното'} е по-силно`, where: `24R, канали ${p.l} и ${p.r}`, why: 'Двете страни на един инструмент обикновено са почти равни.', evidence: `около ${Math.abs(p.off)} dB разлика за последната минута`, sure: 'вероятно', steps: ['Сравни gain на двата канала на 24R.', 'На 23.12 помогна gain да се мръдне и да се върне.'] });

  // --- Levels: plays on the 24R, silent on the 32
  if (flow?.lost?.length) { const all = !flow.through && flow.lost.length >= 2;
    add({ id: all ? 'signal-lost' : 'signal-lost-some', level: all ? 'crit' : 'warn', title: all ? 'Звукът от 24R не стига до 32-ката' : `Свири на 24R, но мълчи на 32-ката: ${flow.lost.map((x) => x.name).join(', ')}`, where: '24R → AVB → Мак → SuperRack → USB → 32-ката',
      why: all ? 'На 24R има сигнал, а нито един от тези канали не се връща по USB.' : 'Другите канали минават, затова проблемът е само в пътя на тези.', evidence: `${flow.lost.length} от ${flow.checked} свирещи канала мълчат на 32-ката`, sure: all ? 'сигурно' : 'вероятно: gate в плъгин също може да го спре',
      steps: all ? ['Виж входните метри в SuperRack: мълчат ли, проблемът е в AVB, движат ли се, е след него.', 'Провери дали SuperRack работи и дали 32-ката се вижда по USB.'] : ['Виж рака на канала в SuperRack: вход, bypass, gate.'], kb: 'knowledge/emergency-no-sound.md' }); }

  // --- Connections that differ from what a person has accepted (lib/known.mjs)
  for (const c of changes) { const no = c.answer && !c.answer.mine, n = c.list.length, name = { r24: '24R', c32: '32-ката', sr: 'SuperRack', song: 'Studio One' }[c.dev]; add({ id: `change-${c.dev}`, change: c.id, level: no || c.list.some((x) => x.risky) ? 'warn' : 'info', title: `${name}: ${n === 1 ? 'една връзка е сменена' : `${n} връзки са сменени`}${no ? ', и не сме ние' : ''}`, where: c.usual === null ? name : `${name}, „${c.place}“`, why: c.usual === null ? 'Различно е от обичайното.' : `Обичайното е „${c.usual}“.`, evidence: c.list.slice(0, 4).map((x) => `${x.what}: ${x.from} → ${x.to}`).join('; ') }); }

  // --- Path of each channel
  const dead = trace.filter((t) => t.active && t.problem);
  if (dead.length) add({ id: 'dead-channels', level: 'warn', title: `Отворени канали без сигнал: ${dead.map((t) => t.name || t.n).join(', ')}`, where: '32-ката и SuperRack', why: 'Каналът е отворен, но по пътя му липсва връзка.', evidence: dead.map((t) => `${t.n} ${t.name}: ${t.problem}`).join('; '), steps: ['Виж реда на канала в таблицата по-долу.'], kb: 'system/signal-map.md' });
  const b = trace.filter((t) => t.src === 'usb' && t.backup !== 'none');
  const bad = b.filter((t) => t.backup !== 'ok');
  if (bad.length) add({ id: 'backup', level: 'warn', title: `Резервът по AVB е верен само за ${b.length - bad.length} от ${b.length} канала`, where: '32-ката, AVB източници', why: 'Ако Макът спре и превключиш на AVB, част от каналите ще са празни, а други ще пуснат чужд звук.', evidence: bad.filter((t) => t.backup === 'wrong').map((t) => `${t.name} ще пусне ${t.backupName}`).slice(0, 5).join('; '), steps: ['Не превключвай на AVB, докато не направим резервната сцена.', 'Верните номера са в картата на сигнала.'], kb: 'system/signal-map.md' });
  const ph = c32 ? c32.channels.filter((c) => c.phantom && c.src !== 'analog') : [];
  if (ph.length) add({ id: 'phantom', level: 'info', title: 'Пуснато 48V на канал, който не ползва микрофонен вход', where: '32-ката', why: 'Обикновено не пречи, но 48V стои на вход, който може някой да включи.', evidence: ph.map((c) => `${c.n} ${c.name || ''}`.trim()).join(', '), sure: 'вероятно', steps: ['Провери какво е включено в този вход, преди да спираш 48V.'] });
  const mix = trace.filter((t) => { const a = /\bS(\d)\b/.exec(t.stageName || ''), z = /\bS(\d)\b/.exec(t.name || ''); return a && z && a[1] !== z[1]; });
  if (mix.length) add({ id: 'names', level: 'info', title: 'Един микрофон с две имена', where: '24R и 32-ката', why: 'Който търси микрофона по име, ще хване грешния канал.', evidence: mix.map((t) => `24R: „${t.stageName}“, 32-ката: „${t.name}“`).join('; '), sure: 'вероятно', steps: ['Говори в микрофона и виж кой канал мърда.'], ask: `Кое име е вярно за микрофона: ${mix.map((t) => `„${t.stageName}“ или „${t.name}“`).join('; ')}?`, kb: 'findings.md' });
  if (unwritten) add({ id: 'disk-write', level: 'warn', title: 'Не мога да записвам дневника', where: 'Диск на Мака', why: 'Наблюдавам както преди, но ако Макът спре сега, последните редове ще се изгубят.', evidence: `Дискът отказва запис (${unwritten.code}). Пазя редовете в паметта и опитвам пак на всеки 5 секунди.`, steps: ['Провери има ли свободно място на диска на Мака.', 'Ако записваш в Studio One, провери дали записът върви.'], simple: 'Кажи на техника, че дискът на Мака не приема запис.', kb: '' });
  if (mac.disk && mac.disk.freeGB < 150) add({ id: 'disk', level: 'warn', title: `Остават ${mac.disk.freeGB} GB за записи`, where: 'Диск iMac Extend', why: 'Многоканалният запис може да спре по средата.', evidence: `${mac.disk.freeGB} от ${mac.disk.totalGB} GB`, steps: ['Освободи място преди следващия запис.'] });
  for (const u of unusual.slice(0, 8)) add({ id: `unusual-${u.key}`, level: 'info', title: `Необичайно: ${u.label}`, where: u.where, why: `Досега беше „${u.usual}“ (${u.days} дни подред).`, evidence: `Сега е „${u.now}“`, sure: 'предположение', steps: ['Ако е нарочно, натисни „Нормално е“ и ще го запомня.'] });

  // What it means for the hall, in one sentence, and one short step for a person who is not a technician.
  const open = trace.filter((t) => t.active), viaMac = open.filter((t) => t.src === 'usb').length, mute = 'В залата не се чува нищо.', part = c32 ? `${viaMac} от ${open.length} отворени канала идват през Мака и в залата би трябвало да мълчат.` : 'Каналите, които минават през Мака, би трябвало да мълчат в залата.', none = 'Залата не е засегната.';
  const HALL = { 'avb-errors': part, 'avb-streams': 'Част от каналите през Мака би трябвало да мълчат в залата.', 'usb-missing': part, 'sr3-missing': part, 'superrack-off': part, rate: 'Звукът през Мака може да се накъсва или да спре.', 'main-mute': mute, 'r24-main-mute': mute, 'r24-main-source': 'В залата не се чува миксът от 32-ката.', 'main-lost': 'Може в залата да няма звук.', 'signal-lost': 'Каналите от 24R мълчат в залата.', 'offline-c32': 'Не знам. Звукът може да си върви.', 'offline-r24': 'Не знам. Ако 24R е изключена, няма звук.', 'fx-mute': 'Гласовете се чуват, но без ефект.', backup: 'Сега нищо не е засегнато. Важно е само ако Макът спре.', names: none, phantom: none, disk: none, 'not-recording': none, 'rec-dropped': none, 'rec-loop': none, 'rec-none': none };
  const TELL = 'Кажи на техника.', EASY = { 'offline-c32': 'Ако пултът е изключен, това е нормално.', 'offline-r24': 'Ако пултът е изключен, това е нормално.', 'main-mute': 'Кажи на техника веднага: Main е на mute.', 'r24-main-mute': 'Кажи на техника веднага: Main на 24R е на mute.', sip: 'Не натискай Solo на никой канал.', 'superrack-off': 'Кажи на техника: SuperRack не е пуснат.', 'not-recording': 'Пусни записа в Studio One, ако днес се записва.' };
  for (const a of A) { const h = HALL[a.id] || (/^(rec-|unusual-)/.test(a.id) ? none : ''); if (h) a.hall = h; if (!a.simple) a.simple = EASY[a.id] || (/^clock-/.test(a.id) ? 'Изчакай минута. Ако остане така, кажи на техника.' : /^(band|group)-/.test(a.id) ? 'Ако песента е започнала, махни mute от групата на 32-ката.' : /^closed-/.test(a.id) ? 'Ако този човек трябва да се чува, отвори канала му.' : TELL); }

  A.sort((x, y) => LEVEL[y.level] - LEVEL[x.level]);
  return { id: 'sound', title: 'Звук', resting, trace, alerts: A, chain: chain({ c32, r24, mac, sr, running, live, avbErr, resting }), ...headline(A, { resting, mac, c32, r24 }) };
}

// The 24R's Main must read exactly the two AVB channels on which the 32 sends its Main (64 = left, 65 = right).
export function mainLink(c32, r24) { const sent = Object.entries(c32.avbSend).filter(([, v]) => v === 64 || v === 65).map(([k]) => Number(k)); const got = r24.main?.avbIn || []; return r24.main?.external === true && got.length === 2 && got[0] !== got[1] && got.every((x) => sent.includes(x)); }

// accepted = how many serious things a person has already called normal. They stay in the list, but no longer decide the first sentence.
export function headline(A, { resting, mac, c32, r24 }, accepted = 0) {
  if (resting) return { level: 'rest', headline: 'Системата почива' };
  const crit = A.filter((a) => a.level === 'crit');
  if (crit.length) return { level: 'crit', headline: crit[0].title };
  if (!mac.streams && !mac.devices && !c32 && !r24) return { level: 'unknown', headline: 'Още събирам данни' };
  const pathKnown = mac.streams && mac.avbErrors && mac.devices && c32 && r24 && c32.clock === 1 && r24.clock === 1;
  if (!pathKnown) return { level: 'warn', headline: 'Виждам само част от системата' };
  const warn = A.filter((a) => a.level === 'warn').length;
  return warn ? { level: 'warn', headline: `Пътят е цял до кросоувъра. ${warn === 1 ? 'Едно нещо иска' : `${warn} неща искат`} внимание` } : { level: 'ok', headline: accepted ? 'Нищо ново. Остава само приетото за нормално' : 'Пътят е цял до кросоувъра' };
}

function chain({ c32, r24, mac, sr, running, live, avbErr, resting }) {
  const d = (n) => mac.devices?.find((x) => x.name === n);
  const u = resting ? 'rest' : 'unknown';
  const node = (id, title, level, detail) => ({ id, title, level, detail });
  // Seen live on 2026-12-22 at 23:51: with the 24R gone, macOS still said "streaming" and logged no errors.
  // So those two signs alone never prove that AVB works: the 24R must answer and the clock must be locked.
  const avbProof = r24 && r24.clock === 1 && (!c32 || c32.clock === undefined || c32.clock === 1);
  const avb = avbErr || (mac.streams && live < AVB_STREAMS_EXPECTED) ? 'crit' : mac.streams && mac.avbErrors && avbProof ? 'ok' : u;
  return [
    node('r24', '24R', r24 ? (r24.clock !== undefined && r24.clock !== 1 ? 'warn' : 'ok') : u, r24 ? (r24.clock !== undefined && r24.clock !== 1 ? 'няма стабилен AVB часовник' : `сцена „${r24.scene}“`) : 'няма връзка'),
    node('avb', 'AVB', avb, avbErr ? 'грешки по потоците' : mac.streams && live === AVB_STREAMS_EXPECTED && !avbProof ? 'Макът казва „върви“, но не е потвърдено' : mac.streams ? `${live} от ${AVB_STREAMS_EXPECTED} потока` : 'няма данни'),
    node('mac', 'Мак', mac.devices ? (d('SR3')?.rate === 48000 ? 'ok' : 'crit') : u, mac.devices ? (d('SR3') ? `SR3 на ${d('SR3').rate / 1000} kHz` : 'SR3 липсва') : 'няма данни'),
    node('sr', 'SuperRack', running === null ? u : running ? 'ok' : resting ? 'rest' : 'crit', running ? (sr?.snapshot ? `снимка „${sr.snapshot}“` : 'работи') : running === false ? 'не е пуснат' : 'няма данни'),
    node('usb', 'USB', mac.devices ? (d('StudioLive 32') ? 'ok' : resting ? 'rest' : 'crit') : u, mac.devices ? (d('StudioLive 32') ? 'Макът вижда 32-ката' : 'няма връзка') : 'няма данни'),
    node('c32', '32-ката', c32 ? (c32.clock !== undefined && c32.clock !== 1 ? 'warn' : 'ok') : u, c32 ? (c32.clock !== undefined && c32.clock !== 1 ? 'няма стабилен AVB часовник' : `сцена „${c32.scene}“`) : 'няма връзка'),
    node('main', 'Main 32', c32?.main ? (c32.main.mute ? 'crit' : 'ok') : u, c32?.main ? (c32.main.mute ? 'на mute' : `фейдър ${Math.round(c32.main.fader)}`) : 'няма данни'),
    node('out', '24R изход', r24?.main ? (r24.main.mute || (c32 && !mainLink(c32, r24)) ? 'crit' : c32 ? 'ok' : u) : u, r24?.main ? (r24.main.mute ? 'на mute' : c32 && !mainLink(c32, r24) ? 'не взима Main' : `Main от AVB ${r24.main.avbIn.slice().sort((x, y) => x - y).join('/')}`) : 'няма връзка'),
    node('venu', 'VENU360', mac.crossover === true ? 'ok' : u, mac.crossover === true ? 'включен' : mac.crossover === false ? 'не се вижда' : 'не се следи'),
    node('amps', 'Усилватели', u, 'не се следят'),
  ];
}
export { NAME as SOURCE_NAME };
