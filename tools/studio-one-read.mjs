#!/usr/bin/env node
/*
 * studio-one-read.mjs: one READ-ONLY look at Studio One, in the terminal. The program „Светлина - Аудио“ shows the same all the time.
 * The link, the guard (only "Subscribe" and keep-alive may leave) and the words are in monitor/lib/daw.mjs; its tests are in monitor/test.mjs ("Studio One live").
 * Usage: ~/.local/node/bin/node studio-one-read.mjs
 */
import { DawLink, checks } from '../monitor/lib/daw.mjs';
const link = new DawLink(), end = (code) => { link.stop(); setTimeout(() => process.exit(code), 700); };
const late = setTimeout(() => { console.error('Studio One не се обажда по мрежата: или не работи, или отдалеченото управление е изключено.'); end(1); }, 12000);
link.on('blocked', (c) => console.error('Пазачът спря пакет', c));
link.on('state', (s) => { clearTimeout(late); console.log(`Песен: ${s.song}\nЗаписва: ${s.recording ? 'ДА' : 'не'}\nГотови за запис: ${s.armed} от ${s.tracks} писти\nМясто: ${s.room}${checks(s).map((c) => `\n${c.level === 'warn' ? '⚠️' : ' •'} ${c.title}: ${c.detail}`).join('')}`); end(0); });
link.start();
