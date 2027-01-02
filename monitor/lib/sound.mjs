// sound.mjs: the "sound" system. Takes what the collectors read and says: what works, what does not, where, why, what to try.
// Pure functions: no network, no files, no writes. Other systems (video, lights) can be added as sibling modules
// that return the same shape: { id, title, level, headline, chain, alerts }.

export const AVB_STREAMS_EXPECTED = 3; // three 8-channel streams from the 24R to the Mac
const LEVEL = { crit: 3, warn: 2, info: 1 };
const NAME = { analog: /*=word*/'analog', avb: 'AVB', usb: 'USB', sd: 'SD card' };

// What the 32 puts on an AVB number: a socket (the channel plays its socket, or its Digital Send Source is Analog), or the digital sound it already plays.
export function sentBy(c32, avb) { const c = c32?.channels[(c32.avbSend[avb] || 0) - 1]; return c ? { ch: c.n, socket: c.send === 'analog' || c.src === 'analog' ? c.analog : 0, special: c.send === 'analog' && c.src !== 'analog' } : null; }

export function traceChannels(c32, r24, sr) {
  if (!c32) return [];
  const byUsb = {};
  for (const r of sr?.racks || []) for (const o of r.out) if (o.usb) byUsb[o.usb] = { rack: r, leg: o.leg };
  const stage = (avb) => { if (!avb || !r24) return null; const n = r24.avbSend[avb]; return n >= 1 && n <= 32 ? { ch: n, name: r24.channels[n - 1]?.name || '' } : null; };
  // Where the sound physically enters: a socket on the 24R, or a socket on the 32 that travels to the 24R over AVB first.
  const origin = (ch) => { const s = r24?.channels[ch - 1]; if (!s) return null; if (s.src === "analog") return { dev: "24R", input: s.analog }; if (s.src === "avb") { const from = sentBy(c32, s.avb); return !from ? null : from.socket ? { dev: "SL32", input: from.socket, via: s.avb } : { dev: "SL32, channel", input: from.ch, via: s.avb, back: true }; } return null; };
  return c32.channels.map((c) => {
    const t = { n: c.n, name: c.name, mute: c.mute, fader: c.fader, src: c.src, input: c[c.src], phantom: c.phantom, problem: null, backup: 'none' };
    t.active = !c.mute && (c.fader ?? 0) > 0;
    if (c.src === 'usb' && sr && !sr.error) {
      const hit = byUsb[c.usb];
      if (!hit) t.problem = `No rack sends to USB ${c.usb}`;
      else {
        t.rack = hit.rack.rack; t.rackName = hit.rack.name; t.plugins = hit.rack.plugins.filter((p) => !p.off).length;
        const inp = hit.rack.in.find((x) => x.leg === hit.leg) || hit.rack.in[0];
        if (!inp) t.problem = `Rack ${hit.rack.rack} “${hit.rack.name}” has no input`;
        else if (inp.avb) {
          t.avbNeeded = inp.avb;
          const s = stage(inp.avb);
          if (s) { t.stageCh = s.ch; t.stageName = s.name; t.origin = origin(s.ch); if (r24 && !t.origin) t.problem = `Channel ${s.ch} on the 24R has no input`; } else if (r24) t.problem = `The 24R sends nothing on AVB ${inp.avb}`;
          if (r24) { const now = stage(c.avb); t.backupNow = c.avb; t.backupName = now?.name || null; t.backup = !now ? 'empty' : s && now.ch === s.ch ? 'ok' : 'wrong'; }
        }
      }
    }
    // Taken straight from the network, past the Mac: shown with its own field, because it has no rack and no reserve.
    if (c.src === 'avb') { const s = stage(c.avb); if (s) t.direct = { ...s, origin: origin(s.ch) }; }
    return t;
  });
}

import { loopSpan } from './daw.mjs'; import { OURS } from './topology.mjs';
// The judgement was written for five places: the 24R, the 32, the Mac, SuperRack and Studio One (PLACES in lib/topology.mjs). In a building where one of them is missing,
// what speaks of it is left out, so that nobody is warned about a console that they do not have. present = null: all five are here.
const NEEDS = [[/^avb-|^path-avb$/, 'r24', 'mac'], [/^usb-missing$|^path-usb$/, 'mac', 'c32'], [/^sr3-missing$|^rate$|^path-mac$/, 'mac', 'sr'], [/^superrack-off$|^path-sr$/, 'sr'], [/^(not-recording|rec-)/, 'song'], [/^(offline-r24|clock-r24|path-r24)$/, 'r24'], [/^(offline-c32|clock-c32|path-c32|path-main)$/, 'c32'], [/^(signal-lost|main-lost|r24-main|path-out)/, 'c32', 'r24'], [/^path-(venu|amps)$/, 'c32', 'r24', 'mac', 'sr', 'song']];
export const here = (id, present) => !present || NEEDS.every(([re, ...places]) => !re.test(id) || places.every((p) => present.has(p)));

// What a person does when macOS does not let the program into the local network. Seen on 2026-12-30 after a restart: allowed in the settings, and still nothing came.
const LET_IN = ['On the Mac: System Settings → Privacy & Security → Local Network. Turn “Light Audio” off and on again.', 'Here: Settings → “Stop watching”, then “Start watching”.'];
export function assess({ c32, r24, mac = {}, sr, unusual = [], expectConsoles = true, flow = null, changes = [], loops = [], rec = null, unrecorded = null, daw = null, dropped = null, unwritten = null, present = null, names = OURS, net = null, talk = null }) {
  const A = [];
  const add = (a) => A.push({ sure: 'certain', steps: [], ...a });
  const dev = (n) => mac.devices?.find((d) => d.name === n);
  const running = mac.procs ? mac.procs.superrack !== null : null;
  const trace = traceChannels(c32, r24, sr);
  const usbCount = c32 ? c32.channels.filter((c) => c.src === 'usb').length : null;
  const resting = running === false && !c32 && !r24 && (!present || ['c32', 'r24', 'sr'].some((p) => present.has(p)));

  // --- AVB: 24R -> Mac
  const live = mac.streams?.filter((s) => s.streaming).length;
  const avbErr = mac.avbErrors?.lines > 0;
  if (!resting && avbErr) add({ id: 'avb-errors', level: 'crit', title: 'AVB from the 24R to the Mac is breaking', where: '24R → AVB → Mac',
    why: 'The Mac reports an error on the AVB streams. It was like this on 22 December, when there was no sound in the speakers.', evidence: `${mac.avbErrors.lines} error messages in 2 seconds`,
    steps: ['Open AVB Configuration → ATDECC Controller and look at the ticks of the streams from the 24R.', 'Watch the input meters in SuperRack: if they are silent, the problem is here.'], kb: 'knowledge/emergency-no-sound.md' });
  if (!resting && mac.streams && live < AVB_STREAMS_EXPECTED) add({ id: 'avb-streams', level: 'crit', title: `${live} of ${AVB_STREAMS_EXPECTED} AVB streams reach the Mac`, where: '24R → AVB → Mac',
    why: 'Each stream carries 8 channels. A missing stream silences its channels in SuperRack and on the SL32.', evidence: mac.streams.map((s) => `${s.id.slice(-1)}: ${s.streaming ? 'runs' : 'stopped'}`).join(', ') || 'no streams',
    steps: ['Check that the 24R is on and connected to the switch.', 'Look at the ticks in AVB Configuration → ATDECC Controller.'], kb: 'knowledge/emergency-no-sound.md' });

  // --- Mac: aggregate device, USB, SuperRack
  if (mac.devices && !resting) {
    if (names.usb && !dev(names.usb)) add({ id: 'usb-missing', level: 'crit', title: 'The Mac does not see the SL32 over USB', where: 'Mac → USB → SL32', why: 'The processed sound goes back to the SL32 through this very cable.', evidence: `There is no “${names.usb}” among the audio devices`, steps: c32 ? ['The SL32 is on and answers. Check the USB cable between it and the Mac.', 'If the cable is in place, the connection may be stuck. A restart of the SL32 brings it back, but stops all sound: first switch off the amplifiers and tell the people.'] : ['Check that the SL32 is on and the USB cable is in place.'], simple: 'Check that the USB cable between the SL32 and the Mac is in place.', kb: 'knowledge/emergency-no-sound.md' });
    if (names.sr && !dev(names.sr)) add({ id: 'sr3-missing', level: 'crit', title: `The aggregate device ${names.sr} is missing`, where: 'Mac, Audio MIDI Setup', why: `SuperRack takes and sends the sound through ${names.sr}.`, evidence: `There is no “${names.sr}” among the audio devices`, steps: [`Open Audio MIDI Setup and only look whether ${names.sr} is in the list.`], kb: 'system/mac-audio.md' });
    const off = [names.sr, names.usb, names.avb].map(dev).filter((d) => d && d.rate !== 48000);
    if (off.length) add({ id: 'rate', level: 'crit', title: 'Different sample rates', where: 'Mac', why: 'Everything on the way works at 48 kHz. Another value stops the sound or breaks it up.', evidence: off.map((d) => `${d.name}: ${d.rate} Hz`).join(', '), steps: ['Look at the rate in Audio MIDI Setup.'], kb: 'system/mac-audio.md' });
  }
  if (running === false && c32 && usbCount) add({ id: 'superrack-off', level: 'crit', title: 'SuperRack is not running', where: 'Mac', why: `${usbCount} channels of the SL32 wait for sound from SuperRack.`, evidence: 'The program is not open', steps: ['Open SuperRack Performer and wait for the session to load.'], kb: 'system/mac-audio.md' });

  if (unrecorded) add({ id: 'not-recording', level: 'warn', title: 'The band is playing, but nothing is recorded', where: 'Studio One, recording', why: 'There will be no tracks of what is being played now.', evidence: `${unrecorded.studio ? 'Studio One is running, but no file is growing' : 'Studio One is not running'}. Playing: ${unrecorded.names.join(', ')}`, steps: [unrecorded.studio ? 'Start the recording in Studio One.' : 'Open the song in Studio One and start the recording.', 'If there is no recording today, press “No recording today”.'] });
  if (dropped) add({ id: 'rec-dropped', level: 'warn', title: 'Studio One disappeared while recording', where: 'Studio One, recording', why: 'The program closed or crashed, and the recording was cut off.', evidence: `It was recording from ${new Date(dropped.since).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} to ${new Date(dropped.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`, steps: ['Open the song in Studio One again.', 'If it offers the version it saved by itself, accept it.', 'Start the recording again.'] });
  if (daw?.recording && daw.loop) add({ id: 'rec-loop', level: 'warn', title: 'Recording with Loop on', where: 'Studio One, recording', why: 'When it reaches the end of the loop, Studio One goes back to its start and the recording may be cut in pieces.', evidence: `The loop is ${loopSpan(daw.loop) || 'on'}`, sure: 'likely', steps: ['If the important part has not begun: stop, switch Loop off and start the recording again.', 'If it is already running: do not stop it by yourself, check whether the recording has passed the end of the loop.'] });
  if (daw?.recording && !daw.armed) add({ id: 'rec-none', level: 'warn', title: 'Recording, but no track is ready', where: 'Studio One, recording', why: 'Nothing of what is being played will remain.', evidence: `0 of ${daw.tracks} tracks`, steps: ['Switch on the red buttons of the tracks in Studio One.'] });
  for (const x of rec?.apart || []) add({ id: `rec-apart-${x.n}`, level: 'warn', title: `The track “${x.name}” is silent, but the sound plays`, where: 'Studio One, recording', why: 'The track takes another channel. The recording will be without this sound.', evidence: `“${x.name}” plays on ${x.con === 'r24' ? '24R' : 'SL32'}, channel ${x.ch}, but the input of track ${x.n} is another one and has been silent for at least 20 seconds`, steps: ['Look at the input of the track in Studio One.', 'Do not stop the recording of the other tracks because of this.'] });
  for (const x of rec?.gone || []) add({ id: `rec-gone-${x.n}`, level: 'warn', title: `The track “${x.name}” stopped recording`, where: 'Studio One, recording', why: 'Its file has not grown for 2 minutes, while the others grow.', evidence: `track ${x.n}`, steps: ['Look whether the red button of the track is lit.'] });
  for (const l of loops) add({ id: `loop-${l.ids.join('.')}`, level: 'warn', title: 'The sound comes back into itself', where: 'Connections, closed loop', why: 'The channel hears its own output. As soon as it is opened, it may start to howl.', evidence: l.text, steps: ['See the loop in “Connections”.', 'If it is on purpose, let only the clean input into it: the Digital Send Source of the channel should be Analog.'] });
  // --- Consoles
  if (expectConsoles && !resting) for (const [m, id, name] of [[c32, 'c32', 'SL32'], [r24, 'r24', '24R']]) if (!m && net?.on.includes(id)) add({ id: `offline-${id}`, on: true, level: 'warn', title: id === 'r24' ? 'The 24R is on, but I do not see it' : 'The SL32 is on, but I do not see it', where: 'The control network', why: net.deaf ? 'Another program on this Mac talks with it, but nothing from the network reaches me. Perhaps macOS does not let me in; that was seen after a restart of the Mac.' : 'Another program on this Mac talks with it, but I cannot connect.', evidence: net.deaf ? 'Not one announcement has come from the network' : 'The console does not answer me', sure: net.deaf ? 'likely' : 'certain', hall: 'The sound does not depend on this connection.', steps: net.deaf ? LET_IN : ['Wait a minute, I am trying again.', 'If it stays like this: Settings → “Stop watching”, then “Start watching”.'], kb: 'system/devices.md' });
    else if (!m) add({ id: `offline-${id}`, level: 'warn', title: `No connection to ${name}`, where: 'The control network', why: id === 'r24' ? 'The sound comes in through the 24R and goes out through it to the speakers. If it is off, there is no sound. If only the network does not see it, the sound may work.' : 'I cannot read the settings. The sound may be all right, the connection is only for watching.', evidence: 'The console does not answer', sure: 'certain', steps: ['If the console is off, this is normal.', ...(net?.deaf ? ['If it is on, nothing from the network reaches me:', ...LET_IN] : [])], kb: 'system/devices.md' });
  for (const [m, name] of [[c32, 'SL32'], [r24, '24R']]) if (m && m.clock !== undefined && !clockFine(m)) add({ id: `clock-${m.id}`, level: 'warn', title: `${name} has no stable AVB clock`, where: `${name}, AVB clock`, why: 'Without a common clock the AVB sound crackles or stops. For about a minute after a restart this is normal.', evidence: `State ${m.clock} instead of 1`, sure: 'likely', steps: ['Wait a minute. If it stays like this, look who is “Internal” in Network Clock. Only look.'], kb: 'knowledge/presonus-series3-avb.md' });
  if (c32?.sip) add({ id: 'sip', level: 'crit', title: 'Solo in Place is on', where: 'SL32, Solo', why: 'In this mode a pressed Solo stops all other channels in the speakers too, not only in the headphones.', evidence: 'Solo in Place = on', steps: ['Do not press Solo on any channel.', 'Switch “Solo in Place” off on the Monitor screen of the SL32.'] });
  if (c32?.main?.mute) add({ id: 'main-mute', level: 'crit', title: 'Main on the SL32 is muted', where: 'SL32, Main', why: 'Nothing reaches the speakers.', evidence: 'mute = on', steps: ['Unmute Main, if it is not on purpose.'] });
  // --- The way out: Main of the 32 -> AVB -> Main of the 24R -> crossover
  if (r24?.main?.mute) add({ id: 'r24-main-mute', level: 'crit', title: 'Main on the 24R is muted', where: '24R, Main', why: 'The finished sound of the SL32 goes out to the crossover exactly here.', evidence: 'mute = on', steps: ['Unmute Main on the 24R, if it is not on purpose. Bring the level down first.'] });
  if (c32 && r24?.main && !mainLink(c32, r24)) add({ id: 'r24-main-source', level: 'crit', title: 'The 24R does not take Main from the SL32', where: 'SL32 → AVB → 24R, Main', why: 'Something else, or nothing, would go out to the crossover.', evidence: r24.main.external ? `The 24R reads AVB ${r24.main.avbIn.join('/')}` : 'Main on the 24R is on its own mix', steps: ['Do not touch it while the amplifiers are on. Call somebody from the sound team.'] });
  if (flow?.mainLost) add({ id: 'main-lost', level: 'warn', title: 'Main on the SL32 plays, but it is silent on the 24R', where: 'SL32 → AVB → 24R', why: 'The sound to the speakers goes this way.', evidence: 'Signal in Main of the SL32, silence in Main of the 24R', sure: 'a guess: the meter of the 24R has not been checked yet', steps: ['Is it heard in the hall? If yes, mark “It is normal”, so that I learn.'] });
  const groups = c32 ? [...c32.aux.filter((a) => /sub ?g|drms|acc/i.test(a.name)), ...c32.sub] : [];
  // Learned from the person on 2026-12-23: during a sermon the groups are muted together on purpose, so that nothing surprises the hall. Said once, not once per group.
  const still = groups.filter((x) => x.mute && x.name), sermon = still.length >= 3 && !c32.main?.mute;
  if (sermon) add({ id: 'sermon', level: 'info', title: 'Sermon mode', where: 'SL32, groups', why: 'Several groups are muted together. If somebody starts playing while they are muted, I will say so.', evidence: `Muted: ${[...new Set(still.map((x) => x.name))].join(', ')}`, steps: ['Before a song, unmute the groups.'] });
  for (const g of sermon ? [] : still) add({ id: `group-${g.path}`, level: 'warn', title: `The group “${g.name}” is muted`, where: `SL32, ${g.name}`, why: 'All its channels are silent in the speakers.', evidence: 'mute = on', steps: ['Check whether it is on purpose.'] });
  const fx = c32 ? c32.fxbus.filter((f) => f.mute && c32.fxreturn.some((r) => !r.mute && r.name === f.name)) : [];
  if (fx.length && !sermon) add({ id: 'fx-mute', level: 'warn', title: `The effects are not heard: ${fx.map((f) => f.name).join(', ')}`, where: 'SL32, FX', why: 'The return of the effect is open, but the send to it is muted.', evidence: fx.map((f) => `${f.name}: mute`).join(', '), steps: ['If you want delay and reverb on the vocals, unmute the FX.', 'If it is on purpose, press “It is normal”.'], ask: 'Are the vocal effects muted on purpose?' });

  // --- Levels: a voice in a closed microphone, a band in a muted group, left and right apart
  for (const v of flow?.voices || []) add({ id: `closed-${v.n}`, level: 'warn', title: `Somebody speaks into a muted microphone: ${v.name}`, where: `SL32, channel ${v.n}`, why: 'There is a strong signal on the 24R, but this voice is not heard in the hall.', evidence: v.why, sure: 'likely', steps: ['If this person should be heard, open the channel.'] });
  for (const g of flow?.bands || []) if (g.quiet) add({ id: `band-${g.name}`, stops: true, level: 'warn', title: `Nothing is heard in the hall: the group “${g.name}” is muted`, where: `SL32, ${g.name}`, why: 'The sound reaches the SL32 and stops at this group. The Mac, SuperRack and the network are not the reason.', evidence: g.who.slice(0, 5).join(', '), sure: 'likely', hall: 'These channels are not heard.', simple: 'Tell the technician: a group on the SL32 is muted.', steps: [`Unmute the group “${g.name}” on the SL32.`, 'There is no need to restart anything because of this.'] });
    else add({ id: `band-${g.name}`, level: 'warn', title: `The band is playing, but the group “${g.name}” is muted`, where: `SL32, ${g.name}`, why: 'The channels play, but do not reach Main.', evidence: g.who.slice(0, 5).join(', '), sure: 'likely', steps: ['Unmute the group, if the song has begun.'] });
  for (const p of flow?.apart || []) add({ id: `stereo-${p.id}`, level: 'warn', title: `${p.name}: ${p.off > 0 ? 'the left' : 'the right'} is louder`, where: `24R, channels ${p.l} and ${p.r}`, why: 'The two sides of one instrument are usually almost equal.', evidence: `about ${Math.abs(p.off)} dB difference over the last minute`, sure: 'likely', steps: ['Compare the gain of the two channels on the 24R.', 'On 23 December it helped to move the gain and put it back.'] });

  // --- Levels: plays on the 24R, silent on the 32. When SuperRack is not running, that is the reason, and it is already said.
  if (flow?.lost?.length && running !== false) { const all = !flow.through && flow.lost.length >= 2;
    add({ id: all ? 'signal-lost' : 'signal-lost-some', level: all ? 'crit' : 'warn', title: all ? 'The sound of the 24R does not reach the SL32' : `Plays on the 24R, silent on the SL32: ${flow.lost.map((x) => x.name).join(', ')}`, where: '24R → AVB → Mac → SuperRack → USB → SL32',
      why: all ? 'There is signal on the 24R, but none of these channels comes back over USB.' : 'The other channels come through, so the problem is only on the way of these.', evidence: `${flow.lost.length} of ${flow.checked} playing channels are silent on the SL32`, sure: all ? 'certain' : 'likely: a gate in a plugin can also stop it',
      steps: all ? ['Look at the input meters in SuperRack: if they are silent, the problem is in AVB; if they move, it is after it.', 'Check that SuperRack is running and that the SL32 is seen over USB.'] : ['Look at the rack of the channel in SuperRack: input, bypass, gate.'], kb: 'knowledge/emergency-no-sound.md' }); }

  // --- The talkback reaches the hall during a service (lib/talk.mjs). At a rehearsal nothing is said.
  if (talk) { const at = new Date(talk.open ? talk.from : talk.since).toLocaleTimeString('en-GB'), sec = Math.max(1, Math.round((talk.last - talk.since) / 1000)), road = talk.roads.includes('Main') ? '' : ` through ${talk.roads.join(', ')}`;
    add({ id: 'talkback-hall', level: talk.open ? 'crit' : 'warn', title: talk.open ? 'The talkback is heard in the hall' : 'The talkback was heard in the hall', where: 'SL32, Talk', why: 'The Talk button is for the musicians, but the talkback is sent to Main too. At a rehearsal that is fine, now a service goes on.', evidence: talk.open ? `Talk is pressed since ${at}, the talkback goes to Main${road}` : talk.times > 1 ? `Talk was pressed ${talk.times} times from ${at} to ${new Date(talk.last).toLocaleTimeString('en-GB')}` : `Talk was pressed at ${at} for ${sec} s`, hall: talk.open ? 'Whatever is said into the talkback microphone is heard in the speakers.' : 'It is over now.', simple: talk.open ? 'Let go of the Talk button on the SL32.' : 'Talk is already off. Nothing needs to be done.', steps: talk.open ? ['Let go of the Talk button on the SL32.'] : ['Talk is already off. Nothing needs to be done now.', 'If it should never reach the hall, take the talkback out of Main after the service.'] }); }

  // --- Connections that differ from what a person has accepted (lib/known.mjs)
  for (const c of changes) { const no = c.answer && !c.answer.mine, n = c.list.length, name = { r24: '24R', c32: 'SL32', sr: 'SuperRack', song: 'Studio One' }[c.dev]; add({ id: `change-${c.dev}`, change: c.id, level: no || c.list.some((x) => x.risky) ? 'warn' : 'info', title: `${name}: ${n === 1 ? 'one connection was changed' : `${n} connections were changed`}${no ? ', and it was not us' : ''}`, where: c.usual === null ? name : `${name}, “${c.place}”`, why: c.usual === null ? 'It differs from the usual.' : `The usual is “${c.usual}”.`, evidence: c.list.slice(0, 4).map((x) => `${x.what}: ${x.from} → ${x.to}`).join('; ') }); }

  // --- Path of each channel
  const dead = trace.filter((t) => t.active && t.problem);
  if (dead.length) add({ id: 'dead-channels', level: 'warn', title: `Open channels without a signal: ${dead.map((t) => t.name || t.n).join(', ')}`, where: 'SL32 and SuperRack', why: 'The channel is open, but a connection is missing on its way.', evidence: dead.map((t) => `${t.n} ${t.name}: ${t.problem}`).join('; '), steps: ['See the row of the channel in the table below.'], kb: 'system/signal-map.md' });
  const b = trace.filter((t) => t.src === 'usb' && t.backup !== 'none');
  const bad = b.filter((t) => t.backup !== 'ok');
  if (bad.length) add({ id: 'backup', level: 'warn', title: `The AVB backup is right only for ${b.length - bad.length} of ${b.length} channels`, where: 'SL32, AVB sources', why: 'If the Mac stops and you switch to AVB, some of the channels will be empty and others will play somebody else\'s sound.', evidence: bad.filter((t) => t.backup === 'wrong').map((t) => `${t.name} will play ${t.backupName}`).slice(0, 5).join('; '), steps: ['Do not switch to AVB until the backup scene is made.', 'The right numbers are in the signal map.'], kb: 'system/signal-map.md' });
  const ph = c32 ? c32.channels.filter((c) => c.phantom && c.src !== 'analog') : [];
  if (ph.length) add({ id: 'phantom', level: 'info', title: '48V is on for a channel that does not use a microphone input', where: 'SL32', why: 'It usually does no harm, but 48V stands on an input that somebody may plug into.', evidence: ph.map((c) => `${c.n} ${c.name || ''}`.trim()).join(', '), sure: 'likely', steps: ['Check what is plugged into this input before you switch 48V off.'] });
  const mix = trace.filter((t) => { const a = /\bS(\d)\b/.exec(t.stageName || ''), z = /\bS(\d)\b/.exec(t.name || ''); return a && z && a[1] !== z[1]; });
  if (mix.length) add({ id: 'names', level: 'info', title: 'One microphone with two names', where: '24R and SL32', why: 'Whoever looks for the microphone by name will take the wrong channel.', evidence: mix.map((t) => `24R: “${t.stageName}”, SL32: “${t.name}”`).join('; '), sure: 'likely', steps: ['Speak into the microphone and see which channel moves.'], ask: `Which name of the microphone is right: ${mix.map((t) => `“${t.stageName}” or “${t.name}”`).join('; ')}?`, kb: 'findings.md' });
  if (unwritten) add({ id: 'disk-write', level: 'warn', title: 'I cannot write the diary', where: 'Disk of the Mac', why: 'I watch as before, but if the Mac stops now, the last lines will be lost.', evidence: `The disk refuses to write (${unwritten.code}). I keep the lines in memory and try again every 5 seconds.`, steps: ['Check whether there is free space on the disk of the Mac.', 'If you record in Studio One, check that the recording goes on.'], simple: 'Tell the technician that the disk of the Mac takes no writing.', kb: '' });
  if (mac.disk && mac.disk.freeGB < 150) add({ id: 'disk', level: 'warn', title: `${mac.disk.freeGB} GB left for recordings`, where: 'Recording disk', why: 'A multitrack recording may stop halfway.', evidence: `${mac.disk.freeGB} of ${mac.disk.totalGB} GB`, steps: ['Make space before the next recording.'] });
  for (const u of unusual.slice(0, 8)) add({ id: `unusual-${u.key}`, level: 'info', title: `Unusual: ${u.label}`, where: u.where, why: `Until now it was “${u.usual}” (${u.days} days in a row).`, evidence: `Now it is “${u.now}”`, sure: 'a guess', steps: ['If it is on purpose, press “It is normal” and I will remember it.'] });

  // What it means for the hall, in one sentence, and one short step for a person who is not a technician.
  const open = trace.filter((t) => t.active), viaMac = open.filter((t) => t.src === 'usb').length, mute = 'Nothing is heard in the hall.', part = c32 ? `${viaMac} of ${open.length} open channels come through the Mac and should be silent in the hall.` : 'The channels that come through the Mac should be silent in the hall.', none = 'The hall is not affected.';
  const HALL = { 'avb-errors': part, 'avb-streams': 'Some of the channels through the Mac should be silent in the hall.', 'usb-missing': part, 'sr3-missing': part, 'superrack-off': part, rate: 'The sound through the Mac may break up or stop.', 'main-mute': mute, 'r24-main-mute': mute, 'r24-main-source': 'The mix of the SL32 is not heard in the hall.', 'main-lost': 'There may be no sound in the hall.', 'signal-lost': 'The channels from the 24R are silent in the hall.', 'offline-c32': 'I do not know. The sound may be all right.', 'offline-r24': 'I do not know. If the 24R is off, there is no sound.', 'fx-mute': 'The voices are heard, but without an effect.', backup: 'Nothing is affected now. It matters only if the Mac stops.', names: none, phantom: none, disk: none, 'not-recording': none, 'rec-dropped': none, 'rec-loop': none, 'rec-none': none };
  const TELL = 'Tell the technician.', EASY = { 'offline-c32': 'If the console is off, this is normal.', 'offline-r24': 'If the console is off, this is normal.', 'main-mute': 'Tell the technician at once: Main is muted.', 'r24-main-mute': 'Tell the technician at once: Main on the 24R is muted.', sip: 'Do not press Solo on any channel.', 'superrack-off': 'Tell the technician: SuperRack is not running.', 'not-recording': 'Start the recording in Studio One, if you record today.' };
  for (const a of A) { const h = a.hall || HALL[a.id] || (/^(rec-|unusual-)/.test(a.id) ? none : ''); if (h) a.hall = h; if (!a.simple) a.simple = EASY[a.id] || (/^clock-/.test(a.id) ? 'Wait a minute. If it stays like this, tell the technician.' : /^(band|group)-/.test(a.id) ? 'If the song has begun, unmute the group on the SL32.' : /^closed-/.test(a.id) ? 'If this person should be heard, open their channel.' : TELL); }

  const all = A.filter((a) => here(a.id, present)).sort((x, y) => LEVEL[y.level] - LEVEL[x.level]), path = chain({ c32, r24, mac, sr, running, live, avbErr, resting, names }).filter((n) => here(`path-${n.id}`, present));
  return { id: 'sound', title: 'Sound', resting, trace, alerts: all, chain: path, ...headline(all, { resting, mac, c32, r24, chain: path, present }) };
}

// The 24R's Main must read exactly the two AVB channels on which the 32 sends its Main (64 = left, 65 = right).
export function mainLink(c32, r24) { const sent = Object.entries(c32.avbSend).filter(([, v]) => v === 64 || v === 65).map(([k]) => Number(k)); const got = r24.main?.avbIn || []; return r24.main?.external === true && got.length === 2 && got[0] !== got[1] && got.every((x) => sent.includes(x)); }

const clockFine = (m) => m.clock === 1 || !!m.clockRead; // clockRead: lib/startup.mjs, ClockProof
// accepted = how many serious things a person has already called normal. They stay in the list, but no longer decide the first sentence.
export function headline(A, { resting, mac, c32, r24, chain = [], present = null }, accepted = 0) {
  if (resting) return { level: 'rest', headline: 'The system is resting' };
  const crit = A.filter((a) => a.level === 'crit');
  if (crit.length) return { level: 'crit', headline: crit[0].title };
  if (present && present.size < 5) { // another arrangement: only what is really read may be called fine
    const bad = chain.find((n) => n.level === 'crit' && n.detail); if (bad) return { level: 'crit', headline: `${bad.title || bad.id}: ${bad.detail}` }; const seen = chain.filter((n) => n.level === 'ok').length, n = A.filter((a) => a.level === 'warn').length; if (!seen) return { level: 'unknown', headline: 'I cannot read anything of this system yet' };
    return n || seen < chain.length ? { level: 'warn', headline: n ? `${n === 1 ? 'One thing needs' : `${n} things need`} attention` : 'I see only a part of the system' } : { level: 'ok', headline: 'What I can read is fine' };
  }
  if (!mac.streams && !mac.devices && !c32 && !r24) return { level: 'unknown', headline: 'Still collecting data' };
  const pathKnown = mac.streams && mac.avbErrors && mac.devices && c32 && r24 && clockFine(c32) && clockFine(r24);
  const stop = A.find((a) => a.stops); if (stop) return { level: 'warn', headline: stop.title };
  const unseen = A.filter((a) => /^offline-/.test(a.id)); if (unseen.length && unseen.every((a) => a.on)) return { level: 'warn', headline: unseen.length > 1 ? 'The consoles are on, only I do not see them' : unseen[0].title };
  if (!pathKnown) return { level: 'warn', headline: 'I see only a part of the system' };
  const warn = A.filter((a) => a.level === 'warn').length;
  return warn ? { level: 'warn', headline: `The path is whole as far as the crossover. ${warn === 1 ? 'One thing needs' : `${warn} things need`} attention` } : { level: 'ok', headline: accepted ? 'Nothing new. Only what was accepted as normal remains' : 'The path is whole as far as the crossover' };
}

function chain({ c32, r24, mac, sr, running, live, avbErr, resting, names }) {
  const d = (n) => mac.devices?.find((x) => x.name === n);
  const u = resting ? 'rest' : 'unknown';
  const node = (id, title, level, detail) => ({ id, title, level, detail });
  // Seen live on 2026-12-22 at 23:51: with the 24R gone, macOS still said "streaming" and logged no errors.
  // So those two signs alone never prove that AVB works: the 24R must answer and the clock must be locked.
  const avbProof = r24 && r24.clock === 1 && (!c32 || c32.clock === undefined || clockFine(c32));
  const avb = resting ? 'rest' : avbErr || (mac.streams && live < AVB_STREAMS_EXPECTED) ? 'crit' : mac.streams && mac.avbErrors && avbProof ? 'ok' : u;
  return [
    node('r24', '24R', r24 ? (r24.clock !== undefined && r24.clock !== 1 ? 'warn' : 'ok') : u, r24 ? (r24.clock !== undefined && r24.clock !== 1 ? 'no stable AVB clock' : `scene “${r24.scene}”`) : 'no connection'),
    node('avb', 'AVB', avb, avbErr ? 'errors on the streams' : mac.streams && live === AVB_STREAMS_EXPECTED && !avbProof ? 'The Mac says “runs”, but it is not confirmed' : mac.streams ? `${live} of ${AVB_STREAMS_EXPECTED} streams` : 'no data'),
    node('mac', 'Mac', mac.devices && names.sr ? (d(names.sr)?.rate === 48000 ? 'ok' : 'crit') : u, mac.devices && names.sr ? (d(names.sr) ? `${names.sr} at ${d(names.sr).rate / 1000} kHz` : `${names.sr} is missing`) : 'no data'),
    node('sr', 'SuperRack', running === null ? u : running ? 'ok' : resting ? 'rest' : 'crit', running ? (sr?.snapshot ? `snapshot “${sr.snapshot}”` : 'works') : running === false ? 'not running' : 'no data'),
    node('usb', 'USB', mac.devices && names.usb ? (d(names.usb) ? 'ok' : resting ? 'rest' : 'crit') : u, mac.devices && names.usb ? (d(names.usb) ? 'The Mac sees the SL32' : 'no connection') : 'no data'),
    node('c32', 'SL32', c32 ? (c32.clock !== undefined && !clockFine(c32) ? 'warn' : 'ok') : u, c32 ? (c32.clock !== undefined && !clockFine(c32) ? 'no stable AVB clock' : `scene “${c32.scene}”`) : 'no connection'),
    node('main', 'Main 32', c32?.main ? (c32.main.mute ? 'crit' : 'ok') : u, c32?.main ? (c32.main.mute ? 'muted' : `fader ${Math.round(c32.main.fader)}`) : 'no data'),
    node('out', '24R output', r24?.main ? (r24.main.mute || (c32 && !mainLink(c32, r24)) ? 'crit' : c32 ? 'ok' : u) : u, r24?.main ? (r24.main.mute ? 'muted' : c32 && !mainLink(c32, r24) ? 'does not take Main' : `Main from AVB ${r24.main.avbIn.slice().sort((x, y) => x - y).join('/')}`) : 'no connection'),
    node('venu', 'VENU360', mac.crossover === true ? 'ok' : u, mac.crossover === true ? 'is on' : mac.crossover === false ? 'not visible' : 'not watched'),
    node('amps', 'Amplifiers', u, /*=many*/'not watched'),
  ];
}
export { NAME as SOURCE_NAME };
