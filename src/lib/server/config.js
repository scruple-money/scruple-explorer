import { env } from '$env/dynamic/private';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export class RpcConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RpcConfigError';
  }
}

/**
 * Resolve the explorer's node connection settings from the server environment.
 * The RPC cookie is never returned to the browser; only `publicConfig()` is.
 */
export function getConfig() {
  const rpcUrl = (env.SCRUPLE_RPC_URL || 'http://127.0.0.1:18332').replace(/\/+$/, '');
  const timeoutMs = Number(env.SCRUPLE_RPC_TIMEOUT_MS || 15_000);
  const cookie = (env.SCRUPLE_COOKIE || '').trim() || null;
  let cookieFile = (env.SCRUPLE_COOKIE_FILE || '').trim() || null;
  if (!cookieFile && env.SCRUPLE_DATA_DIR) {
    cookieFile = path.join(env.SCRUPLE_DATA_DIR, '.cookie');
  }
  return {
    rpcUrl,
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 15_000,
    cookie,
    cookieFile
  };
}

/** Canonical public origin used for Open Graph, canonical links, and sitemaps. */
export function getSiteOrigin() {
  const configured = (env.SCRUPLE_SITE_URL || env.ORIGIN || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  return 'https://explorer.scruple.money';
}

/** Parse a boolean env var where empty/unset uses `fallback`. */
function envBool(value, fallback = true) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const s = String(value).trim().toLowerCase();
  if (['0', 'false', 'no', 'off'].includes(s)) return false;
  if (['1', 'true', 'yes', 'on'].includes(s)) return true;
  return fallback;
}

/** Analytics-specific explorer settings (all optional, purely explorer-side). */
export function getAnalyticsConfig() {
  const dataDir = (env.SCRUPLE_ANALYTICS_DIR || '').trim() || null;
  const crawlEnabled = envBool(env.SCRUPLE_CRAWL_ENABLED, true);
  const geoEnabled = envBool(env.SCRUPLE_GEO_ENABLED, true);
  const rawInterval = Number(env.SCRUPLE_CRAWL_INTERVAL_MS || 300_000);
  const crawlIntervalMs =
    Number.isFinite(rawInterval) && rawInterval >= 30_000 ? rawInterval : 300_000;
  return {
    dataDir,
    crawlEnabled,
    geoEnabled,
    crawlIntervalMs
  };
}

/** Safe configuration summary for pages and APIs. */
export function publicConfig() {
  const config = getConfig();
  return {
    rpcUrl: config.rpcUrl,
    cookieSource: config.cookie
      ? 'SCRUPLE_COOKIE'
      : config.cookieFile
        ? 'SCRUPLE_COOKIE_FILE'
        : 'unset'
  };
}

/** Read the node's 32-byte hex RPC cookie from the environment or data directory. */
export async function readCookie() {
  const config = getConfig();
  if (config.cookie) return config.cookie;
  if (!config.cookieFile) {
    throw new RpcConfigError(
      'No RPC cookie configured. Set SCRUPLE_COOKIE_FILE to the node data directory .cookie path, ' +
        'or set SCRUPLE_COOKIE directly (see .env.example).'
    );
  }
  const cookiePath = path.isAbsolute(config.cookieFile)
    ? config.cookieFile
    : path.resolve(process.cwd(), config.cookieFile);
  try {
    const cookie = (await readFile(cookiePath, 'utf8')).trim();
    if (!cookie) throw new RpcConfigError(`RPC cookie file is empty: ${cookiePath}`);
    return cookie;
  } catch (error) {
    if (error instanceof RpcConfigError) throw error;
    throw new RpcConfigError(
      `Cannot read RPC cookie at ${cookiePath}: ${error?.message ?? String(error)}. ` +
        'Start the node once so it writes <data-dir>/.cookie, then point SCRUPLE_COOKIE_FILE at it.'
    );
  }
}
