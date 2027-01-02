// state.mjs: turn a console's raw parameter tree into a small readable model.
// Works the same for a saved snapshot and for a live connection (both give a flat Map path -> value).
import { whoIs } from './site.mjs'; import { talkOf } from './talk.mjs';

export function flatten(node, prefix = '', out = new Map()) {
  for (const [k, v] of Object.entries(node?.children || {})) {
    const p = prefix ? `${prefix}/${k}` : k;
    if (v && typeof v === 'object' && v.children) flatten(v, p, out);
    else if (v && typeof v === 'object' && 'value' in v) out.set(p, { value: v.value, range: v.range, strings: v.strings });
    else out.set(p, { value: v });
  }
  return out;
}

// Never keep secrets or people's account names in memory, logs or the interface.
const PRIVATE = /access_?code|passw|passcode|(^|\/|_)pin$|registered_user|^(permissions|users)(\/|$)/i;
export function dropPrivate(flat) {
  for (const k of flat.keys()) if (PRIVATE.test(k)) flat.delete(k);
  return flat;
}
export const isPrivate = (path) => PRIVATE.test(path);

export function raw(flat, path) { return flat.get(path)?.value; }
export function real(flat, path) {
  const e = flat.get(path);
  if (!e || typeof e.value !== 'number') return undefined;
  return e.range ? e.range.min + e.value * (e.range.max - e.range.min) : e.value;
}
// Patch value -> input number counted from 1. 0 = nothing patched.
const patch = (flat, path) => { const v = real(flat, path); return v === undefined ? undefined : Math.round(v) + 1; };

// AVB comes in eight groups of 8. For each the console keeps a list of choices and which one is taken: "StudioLive 24R:Send 9-16", or, while the other is off,
// its address and the group counted from 0: "0x000A92FFFE000024:1 (offline)". null = the list is not known now (see ucnet.mjs). who '' = nothing is chosen.
export function heardFrom(e) {
  const list = e?.strings, at = list?.length > 1 && typeof e.value === 'number' ? e.value * (list.length - 1) : NaN, text = Math.abs(at - Math.round(at)) < 0.01 ? list[Math.round(at)] : undefined; if (typeof text !== 'string') return null; if (/^none$/i.test(text)) return { who: '', send: 0 };
  const off = /^0x([0-9A-F]{16}):(\d+)/i.exec(text); if (off) return { who: whoIs(off[1]) || off[1], send: +off[2] + 1 }; const on = /^(.*):\s*Send (\d+)-\d+$/i.exec(text); if (!on) return { who: text, send: 1 };
  return { who: /24R/.test(on[1]) ? 'r24' : /StudioLive 32/.test(on[1]) ? 'c32' : on[1], send: (+on[2] + 7) / 8 };
}
export const SOURCES = ['analog', 'avb', 'usb', 'sd'];
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const bool = (v) => v === true || v === 1;

export function consoleModel(flat, id) {
  if (!flat || !flat.size) return null;
  const strip = (path) => ({
    name: text(raw(flat, `${path}/username`)) || text(raw(flat, `${path}/name`)),
    mute: bool(raw(flat, `${path}/mute`)),
    fader: round1(raw(flat, `${path}/volume`)),
  });
  const list = (group, n) => {
    const a = [];
    for (let i = 1; i <= n; i++) if (flat.has(`${group}/ch${i}/mute`)) a.push({ n: i, path: `${group}/ch${i}`, ...strip(`${group}/ch${i}`) });
    return a;
  };
  const channels = list('line', 64).map((c) => {
    const p = c.path;
    const src = SOURCES[Math.round((raw(flat, `${p}/inputsrc`) ?? 0) * 3)];
    const aux = [];
    for (let i = 1; i <= 32; i++) if (bool(raw(flat, `${p}/assign_aux${i}`))) aux.push(i);
    const sends = {}; for (const i of aux) { const v = raw(flat, `${p}/aux${i}`); if (typeof v === 'number' && v >= 0.05) sends[i] = Math.round(v * 100) / 100; } // how much of it goes to each mix; under 0.05 nothing is heard
    return { ...c, src, sends, analog: patch(flat, `${p}/adc_src`), avb: patch(flat, `${p}/avb_src`), usb: patch(flat, `${p}/usb_src`),
      sd: patch(flat, `${p}/sd_src`), gain: round1(real(flat, `${p}/preampgain`)), phantom: bool(raw(flat, `${p}/48v`)),
      toMain: bool(raw(flat, `${p}/lr`)), subs: [1, 2, 3, 4].filter((i) => bool(raw(flat, `${p}/sub${i}`))), aux, send: raw(flat, `${p}/digsendsrc`) === 0 ? 'analog' : 'digital', postDsp: bool(raw(flat, `${p}/dawpostdsp`)) }; // Digital Send Source: 'analog' = its socket goes out to AVB/USB/SD even while the channel itself plays USB
  });
  // Where the Main output takes its sound from. On the 24R it is not its own mix: it takes two AVB channels sent by the 32 (Main L and R).
  const mainOf = () => { const m = list('main', 1)[0]; return m ? { ...m, external: (raw(flat, 'main/ch1/bussrc') ?? 0) > 0, avbIn: [patch(flat, 'main/ch1/avb_src'), patch(flat, 'main/ch1/avb_src2')], limiter: bool(raw(flat, 'main/ch1/limit/limiteron')), postDsp: bool(raw(flat, 'main/ch1/dawpostdsp')) } : null; };
  const avbSend = {};
  for (let i = 1; i <= 64; i++) { const v = patch(flat, `outputpatchrouter/avb${i}_src`); if (v !== undefined) avbSend[i] = v; } // 1..32 channel, 0 none
  const usbSend = {}; for (let i = 1; i <= 64; i++) { const v = patch(flat, `outputpatchrouter/usb${i}_src`); if (v !== undefined) usbSend[i] = v; } // what the console sends into the Mac over USB
  const model = {
    id, model: text(raw(flat, 'global/mixer_name')), firmware: text(raw(flat, 'global/mixer_version')),
    project: text(raw(flat, 'presets/loaded_project_title')), scene: text(raw(flat, 'presets/loaded_scene_title')),
    clock: raw(flat, 'stageboxsetup/avb_clockstatus'), clockOwn: raw(flat, 'stageboxsetup/avb_clocksrc') === 0, params: flat.size, sip: bool(raw(flat, 'mastersection/sipOn')),
    channels, returns: list('return', 3).map((r) => ({ ...r, src: SOURCES[Math.round((raw(flat, `${r.path}/inputsrc`) ?? 0) * 3)], usb: patch(flat, `${r.path}/usb_src`), usb2: patch(flat, `${r.path}/usb_src2`), avb: patch(flat, `${r.path}/avb_src`), toMain: bool(raw(flat, `${r.path}/lr`)) })), // stereo inputs: Aux In 1, Aux In 2, Tape In
    aux: list('aux', 32).map((x) => ({ ...x, group: raw(flat, `${x.path}/busmode`) === 0.5, pair: bool(raw(flat, `${x.path}/link`)), toMain: bool(raw(flat, `${x.path}/lr_assign`)) })), sub: list('sub', 4).map((x) => ({ ...x, toMain: bool(raw(flat, `${x.path}/lr_assign`)) })), fxbus: list('fxbus', 8), fxreturn: list('fxreturn', 8), main: mainOf(),
    avbSend, usbSend, hears: Array.from({ length: 8 }, (_, i) => heardFrom(flat.get(`stageboxsetup/avb_src_${i * 8 + 1}_${i * 8 + 8}`))),
  };
  return { ...model, talk: talkOf(flat, model) };
}
function round1(v) { return typeof v === 'number' ? Math.round(v * 10) / 10 : undefined; }

// Which parameters are worth a line in the diary when they change.
const WATCH = [
  [/^(line|aux|sub|fxbus|fxreturn|return|main)\/ch\d+\/mute$/, 'mute'],
  [/^(line|aux|sub|fxbus|fxreturn|return|main)\/ch\d+\/volume$/, 'fader'],
  [/^(line|return)\/ch\d+\/(inputsrc|adc_src|avb_src|usb_src|sd_src)$/, 'source'],
  [/^main\/ch1\/(bussrc|avb_src|avb_src2)$/, 'source'],
  [/^line\/ch\d+\/digsendsrc$/, 'send'],
  [/^line\/ch\d+\/48v$/, 'phantom'],
  [/^line\/ch\d+\/preampgain$/, 'gain'],
  [/^(line|aux|sub|fxbus|main)\/ch\d+\/username$/, 'name'],
  [/^outputpatchrouter\//, 'patch'],
  [/^presets\/loaded_(scene|project)_title$/, 'scene'],
  [/^stageboxsetup\/avb_(clocksrc|clockstatus)$/, 'clock'],
  [/^(line|aux|sub|main)\/ch\d+\/(gate|comp|eq|limit|filter)\/(?!reduction$)/, 'tone'],
];
export function kindOf(path) { for (const [re, kind] of WATCH) if (re.test(path)) return kind; return null; }

// Did somebody really move it? The console sometimes sends all its faders again, rounded a little differently (up to 0.1 of 100). Seen on 2026-12-23 at 18:19 and 18:26.
export const moved = (w) => w.kind === 'tone' || (typeof w.from === 'number' && typeof w.to === 'number' && w.kind === 'fader' ? Math.abs(w.to - w.from) >= 0.15 : w.from !== w.to);

// Some settings (input source, preamp mode...) come as 4 raw bytes: a little-endian float, like the full state gives. Seen on 2026-12-23 at 18:30.
export const plain = (v) => (Buffer.isBuffer(v) && v.length === 4 ? Math.round(v.readFloatLE(0) * 1e6) / 1e6 : v);
