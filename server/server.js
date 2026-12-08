import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { createApp } from './app.js';

const distDir = fileURLToPath(new URL('./dist', import.meta.url));
const indexHtmlPath = path.join(distDir, 'index.html');
const rootDir = fileURLToPath(new URL('..', import.meta.url));
let buildProcess = null;
let lastBuildAttemptAt = 0;

function ensureClientBuild() {
  if (fs.existsSync(indexHtmlPath) || buildProcess) return;
  const now = Date.now();
  if (now - lastBuildAttemptAt < 10000) return;
  lastBuildAttemptAt = now;

  const viteBinPath = path.join(rootDir, 'web', 'node_modules', '.bin', 'vite');
  const needsWebInstall = !fs.existsSync(viteBinPath);
  console.info('server/dist/index.html missing; starting background web build...');
  buildProcess = needsWebInstall
    ? spawn('sh', ['-c', 'npm --prefix web install --legacy-peer-deps --no-audit --no-fund --prefer-offline && npm run build'], {
      cwd: rootDir,
      stdio: 'inherit',
    })
    : spawn('npm', ['run', 'build'], {
      cwd: rootDir,
      stdio: 'inherit',
    });
  buildProcess.on('error', (err) => {
    console.error('background web build error:', err);
    buildProcess = null;
  });
  buildProcess.on('exit', (code) => {
    console.info('background web build exited with code', code);
    buildProcess = null;
  });
}

ensureClientBuild();

const app = createApp({
  onMissingIndex(req, res, targetIndexPath) {
    if (buildProcess || !fs.existsSync(targetIndexPath)) {
      ensureClientBuild();
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.status(200).type('html').send(
        '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="2"><title>Taminator</title></head><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#090d16;color:#fff"><p>Starting Taminator…</p></body></html>'
      );
      return true;
    }
    return false;
  },
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, '0.0.0.0', () => {
  console.info('server listening on http://0.0.0.0:' + server.address().port);
  server.timeout = 30000; // 30 sec
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
});
