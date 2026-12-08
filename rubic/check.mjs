import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const html = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
const script = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!script) throw new Error('Missing app module');
const dir = mkdtempSync(join(tmpdir(), 'rubic-'));
try {
  const path = join(dir, 'app.mjs');
  writeFileSync(path, script[1]);
  execFileSync(process.execPath, ['--check', path], { stdio: 'inherit' });
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log('Rubic HTML module syntax OK');
