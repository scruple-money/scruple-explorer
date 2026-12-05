import { isPrivateOrReservedIp } from '$lib/analytics.js';
import { getAnalyticsConfig } from './config.js';
import { readStoreJson, writeStoreJson } from './store.js';

const GEO_CACHE_KEY = 'geo-cache';
const GEO_TTL_MS = 7 * 24 * 3_600 * 1000; // 7 days
const GEO_FAIL_TTL_MS = 60 * 60 * 1000; // 1 hour retry on failures

/** @type {Map<string, any>} */
const memoryCache = new Map();
let cacheLoaded = false;
let dirty = false;

async function loadCache() {
  if (cacheLoaded) return;
  cacheLoaded = true;
  const saved = await readStoreJson(GEO_CACHE_KEY, null);
  if (saved && typeof saved === 'object') {
    for (const [ip, entry] of Object.entries(saved)) {
      if (entry && typeof entry === 'object' && Number.isFinite(Number(entry.fetchedAt))) {
        memoryCache.set(ip, entry);
      }
    }
  }
}

async function flushCache() {
  if (!dirty) return;
  dirty = false;
  // Prune expired entries and cap size at 4,096 IPs.
  const now = Date.now();
  const entries = [];
  for (const [ip, entry] of memoryCache.entries()) {
    const ttl = entry.ok ? GEO_TTL_MS : GEO_FAIL_TTL_MS;
    if (now - entry.fetchedAt <= ttl) {
      entries.push([ip, entry]);
    } else {
      memoryCache.delete(ip);
    }
  }
  entries.sort((a, b) => b[1].fetchedAt - a[1].fetchedAt);
  const trimmed = Object.fromEntries(entries.slice(0, 4096));
  await writeStoreJson(GEO_CACHE_KEY, trimmed);
}

function normalizeGeoJs(item) {
  if (!item || !item.country_code || item.country_code === 'nil') return null;
  const lat = Number(item.latitude);
  const lon = Number(item.longitude);
  return {
    ok: true,
    country: item.country || item.country_code,
    countryCode: String(item.country_code).toUpperCase(),
    region: item.region && item.region !== 'nil' ? item.region : '',
    city: item.city && item.city !== 'nil' ? item.city : '',
    lat: Number.isFinite(lat) ? lat : null,
    lon: Number.isFinite(lon) ? lon : null,
    asn: Number.isFinite(Number(item.asn)) ? Number(item.asn) : null,
    org: item.organization_name || item.organization || '',
    isp: item.organization_name || item.organization || '',
    fetchedAt: Date.now()
  };
}

function normalizeIpWhoIs(item) {
  if (!item || item.success !== true || !item.country_code) return null;
  const lat = Number(item.latitude);
  const lon = Number(item.longitude);
  return {
    ok: true,
    country: item.country || item.country_code,
    countryCode: String(item.country_code).toUpperCase(),
    region: item.region || '',
    city: item.city || '',
    lat: Number.isFinite(lat) ? lat : null,
    lon: Number.isFinite(lon) ? lon : null,
    asn: Number.isFinite(Number(item.connection?.asn)) ? Number(item.connection.asn) : null,
    org: item.connection?.isp || item.connection?.org || '',
    isp: item.connection?.isp || item.connection?.org || '',
    fetchedAt: Date.now()
  };
}

async function fetchBatchGeoJs(ips) {
  const results = new Map();
  if (ips.length === 0) return results;
  // GeoJS supports comma-separated batch IP lookups over HTTPS without an API key.
  const query = ips.map((ip) => encodeURIComponent(ip)).join(',');
  try {
    const res = await fetch(`https://get.geojs.io/v1/ip/geo.json?ip=${query}`, {
      headers: { accept: 'application/json', 'user-agent': 'scruple-explorer/0.1' },
      signal: AbortSignal.timeout(5_000)
    });
    if (!res.ok) return results;
    const data = await res.json();
    const list = Array.isArray(data) ? data : [data];
    for (const item of list) {
      if (!item?.ip) continue;
      const norm = normalizeGeoJs(item);
      if (norm) results.set(item.ip, norm);
    }
  } catch {
    // Fall through to individual fallback provider.
  }
  return results;
}

async function fetchSingleIpWhoIs(ip) {
  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      headers: { accept: 'application/json', 'user-agent': 'scruple-explorer/0.1' },
      signal: AbortSignal.timeout(4_000)
    });
    if (!res.ok) return null;
    const data = await res.json();
    return normalizeIpWhoIs(data);
  } catch {
    return null;
  }
}

/**
 * Resolve geolocation metadata for a list of IP addresses.
 * Private/reserved IPs are never queried externally.
 * Results are cached in memory and persisted on disk for 7 days.
 */
export async function geolocateIps(ips) {
  await loadCache();
  const { geoEnabled } = getAnalyticsConfig();

  const now = Date.now();
  const uniquePublic = Array.from(
    new Set(
      (ips ?? [])
        .map((ip) => String(ip ?? '').trim().toLowerCase())
        .filter((ip) => ip && !isPrivateOrReservedIp(ip))
    )
  );

  /** @type {Map<string, any>} */
  const out = new Map();
  const missing = [];

  for (const ip of uniquePublic) {
    const cached = memoryCache.get(ip);
    if (cached) {
      const ttl = cached.ok ? GEO_TTL_MS : GEO_FAIL_TTL_MS;
      if (now - cached.fetchedAt <= ttl) {
        if (cached.ok) out.set(ip, cached);
        continue;
      }
    }
    missing.push(ip);
  }

  if (geoEnabled && missing.length > 0) {
    // Query in chunks of 25 via GeoJS first.
    const unresolved = [];
    for (let i = 0; i < missing.length; i += 25) {
      const chunk = missing.slice(i, i + 25);
      const batch = await fetchBatchGeoJs(chunk);
      for (const ip of chunk) {
        const hit = batch.get(ip);
        if (hit) {
          memoryCache.set(ip, hit);
          out.set(ip, hit);
          dirty = true;
        } else {
          unresolved.push(ip);
        }
      }
    }

    // Fallback to ipwho.is for up to 10 remaining IPs per cycle.
    for (const ip of unresolved.slice(0, 10)) {
      const hit = await fetchSingleIpWhoIs(ip);
      if (hit) {
        memoryCache.set(ip, hit);
        out.set(ip, hit);
      } else {
        memoryCache.set(ip, { ok: false, fetchedAt: Date.now() });
      }
      dirty = true;
    }

    await flushCache();
  }

  return out;
}
