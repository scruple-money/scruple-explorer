import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getAnalyticsConfig } from './config.js';

let resolvedDir = null;
let dirChecked = false;

/**
 * Resolve a writable directory for explorer-side analytics caches and snapshots.
 * Falls back gracefully across configured dir -> systemd STATE_DIRECTORY ->
 * ~/.cache/scruple-explorer -> os.tmpdir()/scruple-explorer-analytics -> null (memory only).
 */
async function ensureStoreDir() {
  if (dirChecked) return resolvedDir;
  dirChecked = true;

  const { dataDir } = getAnalyticsConfig();
  const candidates = [];
  if (dataDir) {
    candidates.push(path.isAbsolute(dataDir) ? dataDir : path.resolve(process.cwd(), dataDir));
  }
  if (process.env.STATE_DIRECTORY) {
    candidates.push(path.join(process.env.STATE_DIRECTORY, 'analytics'));
  }
  const home = os.homedir();
  if (home && home !== '/') {
    candidates.push(path.join(home, '.cache', 'scruple-explorer'));
  }
  candidates.push(path.join(os.tmpdir(), 'scruple-explorer-analytics'));

  for (const candidate of candidates) {
    try {
      await mkdir(candidate, { recursive: true, mode: 0o750 });
      const probe = path.join(candidate, `.write-test-${process.pid}-${Date.now()}`);
      await writeFile(probe, 'ok', 'utf8');
      await unlink(probe).catch(() => {});
      resolvedDir = candidate;
      return resolvedDir;
    } catch {
      // Try next fallback candidate.
    }
  }

  resolvedDir = null;
  return null;
}

function sanitizeKey(name) {
  return String(name ?? 'default')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'default';
}

/** Read a JSON file from the explorer analytics store. Returns `fallback` when missing/corrupt. */
export async function readStoreJson(name, fallback = null) {
  const dir = await ensureStoreDir();
  if (!dir) return fallback;
  const filePath = path.join(dir, `${sanitizeKey(name)}.json`);
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** Atomically persist a JSON object into the explorer analytics store. Never throws. */
export async function writeStoreJson(name, data) {
  const dir = await ensureStoreDir();
  if (!dir) return false;
  const safe = sanitizeKey(name);
  const filePath = path.join(dir, `${safe}.json`);
  const tmpPath = path.join(dir, `.${safe}.${process.pid}.${Date.now()}.tmp`);
  try {
    const payload = JSON.stringify(data);
    await writeFile(tmpPath, payload, { encoding: 'utf8', mode: 0o640 });
    await rename(tmpPath, filePath);
    return true;
  } catch {
    await unlink(tmpPath).catch(() => {});
    return false;
  }
}

/** Return the active persistence directory (or null if operating in-memory only). */
export async function getStoreDir() {
  return ensureStoreDir();
}
