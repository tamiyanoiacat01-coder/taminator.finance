import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const buildResult = spawnSync('npm', ['--prefix', 'web', 'run', 'build'], {
  cwd: rootDir,
  stdio: 'inherit',
});

if (buildResult.status !== 0) {
  process.exit(buildResult.status || 1);
}

const distDir = path.join(rootDir, 'server', 'dist');
const cryptoDbDir = path.join(rootDir, 'server', 'node_modules', '@coinspace', 'crypto-db');

const copies = [
  [path.join(cryptoDbDir, 'logo'), path.join(distDir, 'logo')],
  [path.join(cryptoDbDir, 'logo'), path.join(distDir, 'assets', 'crypto')],
  [path.join(cryptoDbDir, 'logo-dark'), path.join(distDir, 'logo-dark')],
];

for (const [src, dest] of copies) {
  if (fs.existsSync(src)) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.cpSync(src, dest, { recursive: true });
  }
}
