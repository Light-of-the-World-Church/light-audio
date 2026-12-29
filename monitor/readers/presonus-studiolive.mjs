// One more StudioLive console, besides the two that the pages know. It goes through the same guarded connection, so nothing but questions gets out.
import { ConsoleLink } from '../lib/ucnet.mjs'; import { LevelTracker } from '../lib/levels.mjs'; import { consoleModel } from '../lib/state.mjs'; import { ofConsole } from '../lib/tells.mjs';
export const cards = ['presonus-studiolive-24r', 'presonus-studiolive-32-series3'];
export function start({ id, host, meters = false, tell, Link = ConsoleLink }) {
  if (!host) { tell({ online: false, say: 'Its address is not in site.json' }); return () => {}; }
  const link = new Link({ id, host, meters }), levels = new LevelTracker(32); let soon = null, beat = null;
  const say = () => { soon = null; if (!link.online) return; const m = consoleModel(link.flat, id); tell({ online: true, say: m.scene ? `scene “${m.scene}”` : '', ...withLevels(ofConsole(m)) }); };
  const withLevels = (s) => { const L = meters && levels.read(); return L ? { ...s, channels: s.channels.map((c) => ({ ...c, ...(L.ch[c.n - 1]?.in != null && { db: L.ch[c.n - 1].in }) })) } : s; };
  const later = () => { soon ??= setTimeout(say, 500); };
  if (meters) { link.on('levels', (g) => levels.add(g)); beat = setInterval(say, 500); } link.on('online', say); link.on('change', later); link.on('offline', (why) => tell({ online: false, say: why })); link.start();
  return () => { clearTimeout(soon); clearInterval(beat); link.removeAllListeners(); link.stop(); };
}
