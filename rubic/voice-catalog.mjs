import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
const script = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!script) throw new Error('Voice catalog: missing app module');

// Keep the narration helpers and their dependencies, but do not run the DOM code.
const boundary = script[1].indexOf('const $=s=>document.querySelector(s)');
if (boundary < 0) throw new Error('Voice catalog: missing DOM boundary');
const core = script[1].slice(0, boundary);
const data = new Function(core + '\n;return {version: VIDEO_VOICE_BANK_VERSION, clips: videoVoiceBank()};')();
process.stdout.write(JSON.stringify(data, null, 2) + '\n');
