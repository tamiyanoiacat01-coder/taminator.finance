import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function isUpToDate(dir, requiredMarkers) {
  const nmDir = path.join(rootDir, dir, 'node_modules');
  const pkgPath = path.join(rootDir, dir, 'package.json');
  const lockMarker = path.join(nmDir, '.package-lock.json');

  for (const marker of requiredMarkers) {
    if (!fs.existsSync(path.join(nmDir, marker))) {
      return false;
    }
  }

  try {
    if (fs.existsSync(lockMarker) && fs.existsSync(pkgPath)) {
      const pkgMtime = fs.statSync(pkgPath).mtimeMs;
      const lockMtime = fs.statSync(lockMarker).mtimeMs;
      if (pkgMtime > lockMtime) {
        return false;
      }
    }
  } catch {
    return false;
  }

  return true;
}

function runNpmInstall(dir, { preferOffline = true } = {}) {
  const args = ['--prefix', dir, 'install', '--legacy-peer-deps', '--no-audit', '--no-fund'];
  if (preferOffline) {
    args.push('--prefer-offline');
  }
  return new Promise((resolve, reject) => {
    const child = spawn('npm', args, {
      cwd: rootDir,
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`npm install in ${dir} exited with code ${code}`));
    });
  });
}

async function ensureDeps(dir, requiredMarkers) {
  if (isUpToDate(dir, requiredMarkers)) {
    return;
  }
  try {
    await runNpmInstall(dir, { preferOffline: true });
  } catch {
    await runNpmInstall(dir, { preferOffline: false });
  }
}

await Promise.all([
  ensureDeps('server', ['express/package.json', '@coinspace/crypto-db/package.json']),
  ensureDeps('web', ['vite/package.json', 'vue/package.json']),
]);
