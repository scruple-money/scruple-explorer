import { spawnSync } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['run', 'check'], {
  stdio: 'inherit',
  env: process.env
});

if (result.status !== 0) {
  console.error('check verification failed: svelte-check exited non-zero');
  process.exit(1);
}

console.log('check verification passed');
