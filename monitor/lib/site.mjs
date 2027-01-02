// site.mjs: what belongs to one building and not to the program: addresses, folders, hardware numbers. Read from site.json in the folder above the program,
// which is never in git. Without it the consoles are found by what they announce on the network. The form is in site.example.json.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const FILE = process.env.AUDIOSYSTEM_SITE || path.join(path.dirname(fileURLToPath(import.meta.url)), '../../site.json');
const DEMO = process.argv.includes('--demo'); // the invented church takes only the hours of the services, and only from a file that was given to it
const read = () => { if (DEMO && !process.env.AUDIOSYSTEM_SITE) return {}; try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); if (DEMO) return { services: j?.services }; return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch { return {}; } };
export const site = { consoles: {}, devices: {}, avb: {}, recordings: null, disk: '/', ...read() };
// avb: who is behind a hardware number on the AVB network, "0x000A92FFFE000024" -> r24. In the number of a stream the same address stands without its middle FFFE.
export const whoIs = (eui) => { const k = String(eui).toUpperCase(); for (const [id, who] of Object.entries(site.avb || {})) if (id.toUpperCase().replace(/^0X/, '') === k) return who; return null; };
export const whoSends = (mac) => whoIs(`${mac.slice(0, 6)}fffe${mac.slice(6)}`);
// The two outside libraries (package.json): beside the program after `npm install`, or in one place for this Mac.
export const VENDOR = process.env.AUDIOSYSTEM_VENDOR || [path.join(path.dirname(fileURLToPath(import.meta.url)), '../node_modules'), path.join(os.homedir(), '.local/share/audiosystem/vendor/node_modules')].find((d) => fs.existsSync(path.join(d, 'pdfjs-dist'))) || path.join(os.homedir(), '.local/share/audiosystem/vendor/node_modules');
