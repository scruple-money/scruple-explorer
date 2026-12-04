import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['run', 'build'], {
  stdio: 'inherit',
  env: process.env
});

if (result.status !== 0) {
  console.error('build verification failed: npm run build exited non-zero');
  process.exit(1);
}

if (!fs.existsSync('build/index.js')) {
  console.error('build verification failed: build/index.js was not emitted');
  process.exit(1);
}

if (!fs.existsSync('build/server')) {
  console.error('build verification failed: build/server was not emitted');
  process.exit(1);
}

console.log('build verification passed');
