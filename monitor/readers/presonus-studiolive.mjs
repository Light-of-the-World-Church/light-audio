// One more StudioLive console, besides the two that the pages know. It goes through the same guarded connection, so nothing but questions gets out.
import { ConsoleLink } from '../lib/ucnet.mjs'; import { consoleModel } from '../lib/state.mjs';
export const cards = ['presonus-studiolive-24r', 'presonus-studiolive-32-series3'];
export function start({ id, host, tell, Link = ConsoleLink }) {
  if (!host) { tell({ online: false, say: 'Its address is not in site.json' }); return () => {}; }
  const link = new Link({ id, host }); let soon = null;
  const say = () => { soon = null; if (!link.online) return; const m = consoleModel(link.flat, id); tell({ online: true, say: m.scene ? `scene “${m.scene}”` : '', channels: m.channels.filter((c) => c.name).map(({ n, name, mute }) => ({ n, name, mute })) }); };
  const later = () => { soon ??= setTimeout(say, 500); };
  link.on('online', say); link.on('change', later); link.on('offline', (why) => tell({ online: false, say: why })); link.start();
  return () => { clearTimeout(soon); link.removeAllListeners(); link.stop(); };
}
