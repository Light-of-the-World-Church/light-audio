#!/usr/bin/env node
/* demo-other.mjs: the program in an invented building with other devices, so that anybody can see how it looks there before describing their own.
 *
 *   npm run demo:other              examples/small-hall.json, with a stand-in for the X32 (tools/stand-in-x32.mjs)
 *   npm run demo:other -- 8790      on another port
 *
 * Everything it writes is in a temporary folder, which is removed at the end. It connects to nothing outside this computer.
 */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { StandIn } from './stand-in-x32.mjs';
const HERE = path.join(import.meta.dirname, '..'), port = process.argv.slice(2).find((x) => /^\d+$/.test(x)) || '8788', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'light-audio-demo-')), desk = await new StandIn().open(), site = path.join(dir, 'site.json');
fs.writeFileSync(site, JSON.stringify({ devices: { desk: { host: `127.0.0.1:${desk.port}` } } }));
const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(HERE, 'server.mjs'), '--live', '--meters', '--pretend', '--data', path.join(dir, 'data'), '--port', port, ...process.argv.slice(2).filter((x) => !/^\d+$/.test(x))], { stdio: 'inherit', env: { ...process.env, HOME: dir, AUDIOSYSTEM_TOPOLOGY: path.join(HERE, 'examples/small-hall.json'), AUDIOSYSTEM_SITE: site } });
const end = () => p.kill(); process.on('SIGINT', end); process.on('SIGTERM', end); p.on('exit', (code) => { desk.close(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(code || 0); });
