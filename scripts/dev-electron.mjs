// Dev only: keeps the Electron main process in step with its code.
// tsc --watch recompiles electron/ + shared/; when dist-electron changes, Electron restarts.
// (Without this, `npm run dev` compiled main once at start and kept running stale code.)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath is required on Windows: URL.pathname is "/D:/..." which
// otherwise resolves to the broken watch path "D:\D:\...".
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = (n) => path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? `${n}.cmd` : n);
const out = path.join(root, 'dist-electron');

const tsc = spawn(bin('tsc'), ['-p', 'electron/tsconfig.json', '--watch', '--preserveWatchOutput'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], shell: process.platform === 'win32' });
// tsc --watch always re-emits everything once at start: wait for that, then launch,
// and only treat later emits as code changes (otherwise Electron starts twice).
let ready = false;
tsc.stdout.on('data', (d) => {
  const s = String(d).trim();
  if (/error TS/i.test(s)) console.log(s);
  if (!ready && /Watching for file changes/.test(s)) {
    ready = true;
    start();
  }
});

let app = null;
let restarting = false;
function start() {
  app = spawn(bin('electron'), ['.'], { cwd: root, stdio: 'inherit', env: { ...process.env, ELECTRON_DEV: '1' }, shell: process.platform === 'win32' });
  app.on('exit', (code) => {
    if (restarting) return;
    // the user quit Stickies: end dev too
    tsc.kill();
    process.exit(code ?? 0);
  });
}
function restart() {
  if (!app) return start();
  restarting = true;
  app.once('exit', () => {
    restarting = false;
    console.log('[stickies] main process changed, restarted Electron');
    start();
  });
  app.kill();
}

let timer = null;
fs.watch(out, { recursive: true }, (_e, file) => {
  if (!ready || !file || !file.endsWith('.js')) return;
  clearTimeout(timer);
  timer = setTimeout(restart, 600);
});

const stop = () => {
  restarting = true;
  tsc.kill();
  app?.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
