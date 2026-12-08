/**
 * Pure analytics aggregation, time-series bucketing, and peer geography helpers.
 *
 * Dependency-free and safe to import on both the SvelteKit server and the browser.
 */

import {
  asBigInt,
  BLOCK_REWARD_GRAINS,
  circulatingSupplyGrains,
  formatAddressBech32m,
  formatAddressLegacy,
  GRAINS_PER_XSL,
  MAX_BLOCK_BYTES,
  normalizeNetwork,
  percentile,
  TARGET_BLOCK_SECONDS,
  workFromBits,
  workFromHex
} from './format.js';

export const ANALYTICS_RANGES = ['24h', '7d', '30d', 'all'];

const RANGE_SECONDS = {
  '24h': 24 * 3_600,
  '7d': 7 * 24 * 3_600,
  '30d': 30 * 24 * 3_600,
  all: null
};

const BUCKET_CANDIDATES = [
  300, // 5m
  600, // 10m
  900, // 15m
  1_800, // 30m
  3_600, // 1h
  7_200, // 2h
  14_400, // 4h
  21_600, // 6h
  43_200, // 12h
  86_400, // 1d
  172_800, // 2d
  604_800 // 7d
];

const BLOCK_REWARD_NUM = Number(BLOCK_REWARD_GRAINS);

/** Normalize a requested range query parameter to a supported key. */
export function normalizeRange(raw) {
  const value = String(raw ?? 'all').trim().toLowerCase();
  return ANALYTICS_RANGES.includes(value) ? value : 'all';
}

/** Choose a clean bucket interval in seconds targeting ~20..72 points across `spanSeconds`. */
export function chooseBucketSeconds(spanSeconds, maxBuckets = 64) {
  const span = Number(spanSeconds);
  if (!Number.isFinite(span) || span <= 0) return 300;
  for (const candidate of BUCKET_CANDIDATES) {
    if (Math.ceil(span / candidate) <= maxBuckets) {
      return candidate;
    }
  }
  return BUCKET_CANDIDATES[BUCKET_CANDIDATES.length - 1];
}

/**
 * Extract numeric expected work for a block summary/header.
 * Returns null if neither `work` nor `target_bits` is valid.
 */
export function blockWorkNumber(block) {
  if (!block) return null;
  let w = null;
  if (typeof block.work === 'string' && /^[0-9a-fA-F]{64}$/.test(block.work)) {
    w = workFromHex(block.work);
  }
  if (w === null && block.target_bits !== undefined && block.target_bits !== null) {
    w = workFromBits(block.target_bits);
  }
  if (w === null) return null;
  const num = Number(w);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Build bucketed time-series and summary KPIs from per-block analytics summaries.
 *
 * Each input block should have at least `{ height, timestamp, target_bits, tx_count, bytes }`,
 * and optionally verbose fee fields `{ decoded, non_coinbase_txs, non_coinbase_bytes,
 * total_fees, avg_fee_rate, median_fee_rate, max_fee_rate }`.
 */
export function buildChainSeries(rawBlocks, range = 'all') {
  const safeRange = normalizeRange(range);
  const sorted = (rawBlocks ?? [])
    .filter((b) => b && Number.isFinite(Number(b.height)) && Number.isFinite(Number(b.timestamp)))
    .slice()
    .sort((a, b) => Number(a.height) - Number(b.height));

  // Exclude genesis block when post-genesis blocks exist so launch timestamp gaps
  // do not skew intervals, hashrate, or TPS.
  const postGenesis = sorted.filter((b) => Number(b.height) > 0);
  const corpus = postGenesis.length >= 2 ? postGenesis : sorted;

  if (corpus.length === 0) {
    return {
      range: safeRange,
      bucketSeconds: 300,
      spanSeconds: 0,
      points: [],
      summary: emptyChainSummary()
    };
  }

  const latest = corpus[corpus.length - 1];
  const latestTs = Number(latest.timestamp);
  const windowSecs = RANGE_SECONDS[safeRange];
  const cutoffTs = windowSecs === null ? -Infinity : latestTs - windowSecs;

  let startIdx = corpus.findIndex((b) => Number(b.timestamp) >= cutoffTs);
  if (startIdx === -1) startIdx = corpus.length - 1;
  const windowBlocks = corpus.slice(startIdx);
  const prevBeforeWindow = startIdx > 0 ? corpus[startIdx - 1] : null;

  const firstTs = Number(windowBlocks[0].timestamp);
  const spanSeconds = Math.max(0, latestTs - firstTs);
  const bucketSeconds = chooseBucketSeconds(spanSeconds, 60);

  // Align buckets cleanly to multiples of `bucketSeconds`.
  const firstBucket = Math.floor(firstTs / bucketSeconds) * bucketSeconds;
  const lastBucket = Math.floor(latestTs / bucketSeconds) * bucketSeconds;

  /** @type {Map<number, any>} */
  const buckets = new Map();
  if (spanSeconds > 0 && lastBucket >= firstBucket) {
    for (let ts = firstBucket; ts <= lastBucket; ts += bucketSeconds) {
      buckets.set(ts, createEmptyBucket(ts, ts + bucketSeconds));
    }
  }

  let totalTxs = 0;
  let totalNonCoinbaseTxs = 0;
  let totalBytes = 0;
  let totalWork = 0;
  let totalInterval = 0;
  let intervalCount = 0;
  let decodedBlocks = 0;
  let totalFees = 0;
  let totalNonCoinbaseBytes = 0;
  const allMedianRates = [];

  for (let i = 0; i < windowBlocks.length; i += 1) {
    const block = windowBlocks[i];
    const prev = i > 0 ? windowBlocks[i - 1] : prevBeforeWindow;
    const ts = Number(block.timestamp);
    const bucketKey = Math.floor(ts / bucketSeconds) * bucketSeconds;

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = createEmptyBucket(bucketKey, bucketKey + bucketSeconds);
      buckets.set(bucketKey, bucket);
    }

    const txCount = Math.max(0, Number(block.tx_count) || 0);
    const nonCoinbaseTxs =
      block.non_coinbase_txs !== undefined && block.non_coinbase_txs !== null
        ? Math.max(0, Number(block.non_coinbase_txs) || 0)
        : Math.max(0, txCount - 1);
    const bytes = Math.max(0, Number(block.bytes) || 0);
    const work = blockWorkNumber(block) ?? 0;

    let delta = null;
    if (prev && Number.isFinite(Number(prev.timestamp))) {
      const rawDelta = ts - Number(prev.timestamp);
      // Clamp negative/zero timestamp jitter to 1s so work/interval division stays well-defined.
      delta = rawDelta > 0 ? rawDelta : 1;
    }

    bucket.blocks += 1;
    if (bucket.minHeight === null || Number(block.height) < bucket.minHeight) {
      bucket.minHeight = Number(block.height);
    }
    if (bucket.maxHeight === null || Number(block.height) > bucket.maxHeight) {
      bucket.maxHeight = Number(block.height);
    }
    bucket.txCount += txCount;
    bucket.nonCoinbaseTxs += nonCoinbaseTxs;
    bucket.bytes += bytes;
    bucket.workSum += work;
    bucket.workCount += work > 0 ? 1 : 0;

    if (delta !== null) {
      bucket.intervalSum += delta;
      bucket.intervalCount += 1;
      totalInterval += delta;
      intervalCount += 1;
    }

    totalTxs += txCount;
    totalNonCoinbaseTxs += nonCoinbaseTxs;
    totalBytes += bytes;
    totalWork += work;

    if (block.decoded) {
      const blockFees = Math.max(0, Number(block.total_fees) || 0);
      const blockFeeBytes = Math.max(0, Number(block.non_coinbase_bytes) || 0);
      const blockMedianRate = Number(block.median_fee_rate);
      const blockMaxRate = Number(block.max_fee_rate);

      bucket.decodedBlocks += 1;
      bucket.feesSum += blockFees;
      bucket.nonCoinbaseBytes += blockFeeBytes;
      if (Number.isFinite(blockMedianRate) && blockFeeBytes > 0) {
        bucket.medianRates.push(blockMedianRate);
        allMedianRates.push(blockMedianRate);
      }
      if (Number.isFinite(blockMaxRate) && blockMaxRate > bucket.maxFeeRate) {
        bucket.maxFeeRate = blockMaxRate;
      }

      decodedBlocks += 1;
      totalFees += blockFees;
      totalNonCoinbaseBytes += blockFeeBytes;
    }
  }

  const orderedBuckets = Array.from(buckets.values()).sort((a, b) => a.ts - b.ts);

  // Compute finalized per-bucket points.
  const points = orderedBuckets.map((b) => {
    // Elapsed window for rate calculations: use observed inter-block span when available,
    // falling back to bucketSeconds (for empty buckets or the very first post-genesis block).
    const rateSpan =
      b.blocks === 0
        ? bucketSeconds
        : b.intervalSum > 0
          ? b.intervalSum
          : Math.max(TARGET_BLOCK_SECONDS, b.blocks * TARGET_BLOCK_SECONDS);

    const tps = b.blocks === 0 ? 0 : b.txCount / rateSpan;
    const userTps = b.blocks === 0 ? 0 : b.nonCoinbaseTxs / rateSpan;
    const hashrate = b.blocks > 0 && b.workSum > 0 ? b.workSum / rateSpan : null;
    const difficulty = b.workCount > 0 ? b.workSum / b.workCount : null;
    const avgBlockTime = b.intervalCount > 0 ? b.intervalSum / b.intervalCount : null;
    const avgBlockBytes = b.blocks > 0 ? b.bytes / b.blocks : null;
    const fullnessPct = avgBlockBytes === null ? null : (avgBlockBytes / MAX_BLOCK_BYTES) * 100;

    let avgFeeRate = null;
    let medianFeeRate = null;
    let maxFeeRate = null;
    let totalFeesGrains = null;
    let feeSharePct = null;

    if (b.decodedBlocks > 0) {
      avgFeeRate = b.nonCoinbaseBytes > 0 ? b.feesSum / b.nonCoinbaseBytes : 0;
      if (b.medianRates.length > 0) {
        b.medianRates.sort((x, y) => x - y);
        medianFeeRate = percentile(b.medianRates, 0.5);
      } else {
        medianFeeRate = 0;
      }
      maxFeeRate = b.maxFeeRate;
      totalFeesGrains = b.feesSum;
      const totalReward = b.decodedBlocks * BLOCK_REWARD_NUM + b.feesSum;
      feeSharePct = totalReward > 0 ? (b.feesSum / totalReward) * 100 : 0;
    }

    return {
      ts: b.ts,
      endTs: b.endTs,
      minHeight: b.minHeight,
      maxHeight: b.maxHeight,
      blocks: b.blocks,
      txCount: b.txCount,
      nonCoinbaseTxs: b.nonCoinbaseTxs,
      tps,
      userTps,
      hashrate,
      difficulty,
      avgBlockTime,
      avgBlockBytes,
      totalBytes: b.bytes,
      fullnessPct,
      decodedBlocks: b.decodedBlocks,
      avgFeeRate,
      medianFeeRate,
      maxFeeRate,
      totalFeesGrains,
      feeSharePct
    };
  });

  // Compute a gentle 3-point moving average for hashrate to smooth Poisson block-finding variance.
  for (let i = 0; i < points.length; i += 1) {
    const vals = [];
    for (let j = Math.max(0, i - 1); j <= Math.min(points.length - 1, i + 1); j += 1) {
      if (points[j].hashrate !== null) vals.push(points[j].hashrate);
    }
    points[i].hashrateSmoothed =
      vals.length > 0 ? vals.reduce((sum, v) => sum + v, 0) / vals.length : null;
  }

  const effectiveSpan =
    totalInterval > 0
      ? totalInterval
      : spanSeconds > 0
        ? spanSeconds
        : windowBlocks.length * TARGET_BLOCK_SECONDS;

  const avgHashrate = totalWork > 0 && effectiveSpan > 0 ? totalWork / effectiveSpan : null;
  // Estimate latest hashrate from the most recent ~16 blocks for responsiveness.
  const tail = corpus.slice(-Math.min(16, corpus.length));
  let latestHashrate = avgHashrate;
  if (tail.length >= 2) {
    const tailSpan = Number(tail[tail.length - 1].timestamp) - Number(tail[0].timestamp);
    let tailWork = 0;
    for (let i = 1; i < tail.length; i += 1) {
      tailWork += blockWorkNumber(tail[i]) ?? 0;
    }
    if (tailSpan > 0 && tailWork > 0) latestHashrate = tailWork / tailSpan;
  }

  const latestDifficulty = blockWorkNumber(latest);
  const avgTps = effectiveSpan > 0 ? totalTxs / effectiveSpan : 0;
  const avgUserTps = effectiveSpan > 0 ? totalNonCoinbaseTxs / effectiveSpan : 0;
  const peakTps = points.reduce((m, p) => Math.max(m, p.tps ?? 0), 0);
  const avgBlockTime = intervalCount > 0 ? totalInterval / intervalCount : null;
  const avgBlockBytes = windowBlocks.length > 0 ? totalBytes / windowBlocks.length : null;
  const avgFullnessPct =
    avgBlockBytes === null ? null : (avgBlockBytes / MAX_BLOCK_BYTES) * 100;

  allMedianRates.sort((a, b) => a - b);
  const avgFeeRate =
    decodedBlocks > 0 ? (totalNonCoinbaseBytes > 0 ? totalFees / totalNonCoinbaseBytes : 0) : null;
  const medianFeeRate =
    decodedBlocks > 0 ? (allMedianRates.length > 0 ? percentile(allMedianRates, 0.5) : 0) : null;
  const decodedCoveragePct =
    windowBlocks.length > 0 ? (decodedBlocks / windowBlocks.length) * 100 : 0;
  const totalReward = decodedBlocks * BLOCK_REWARD_NUM + totalFees;
  const feeSharePct = decodedBlocks > 0 && totalReward > 0 ? (totalFees / totalReward) * 100 : null;

  return {
    range: safeRange,
    bucketSeconds,
    spanSeconds: effectiveSpan,
    firstHeight: Number(windowBlocks[0].height),
    lastHeight: Number(latest.height),
    points,
    summary: {
      blockCount: windowBlocks.length,
      totalTxs,
      nonCoinbaseTxs: totalNonCoinbaseTxs,
      avgTps,
      avgUserTps,
      peakTps,
      avgHashrate,
      latestHashrate,
      latestDifficulty,
      avgBlockTime,
      avgBlockBytes,
      totalBytes,
      avgFullnessPct,
      decodedBlocks,
      decodedCoveragePct,
      totalFeesGrains: totalFees,
      avgFeeRate,
      medianFeeRate,
      feeSharePct
    }
  };
}

function createEmptyBucket(ts, endTs) {
  return {
    ts,
    endTs,
    minHeight: null,
    maxHeight: null,
    blocks: 0,
    txCount: 0,
    nonCoinbaseTxs: 0,
    bytes: 0,
    workSum: 0,
    workCount: 0,
    intervalSum: 0,
    intervalCount: 0,
    decodedBlocks: 0,
    feesSum: 0,
    nonCoinbaseBytes: 0,
    medianRates: [],
    maxFeeRate: 0
  };
}

function emptyChainSummary() {
  return {
    blockCount: 0,
    totalTxs: 0,
    nonCoinbaseTxs: 0,
    avgTps: 0,
    avgUserTps: 0,
    peakTps: 0,
    avgHashrate: null,
    latestHashrate: null,
    latestDifficulty: null,
    avgBlockTime: null,
    avgBlockBytes: null,
    totalBytes: 0,
    avgFullnessPct: null,
    decodedBlocks: 0,
    decodedCoveragePct: 0,
    totalFeesGrains: 0,
    avgFeeRate: null,
    medianFeeRate: null,
    feeSharePct: null
  };
}

/**
 * Parse a `host:port` or `[ipv6]:port` peer address string.
 * Returns `{ host, port, key }` or `null` when malformed.
 */
export function parsePeerAddr(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return null;

  let host = '';
  let portStr = '';

  if (trimmed.startsWith('[')) {
    const close = trimmed.indexOf(']');
    if (close === -1 || trimmed[close + 1] !== ':') return null;
    host = trimmed.slice(1, close).toLowerCase();
    portStr = trimmed.slice(close + 2);
  } else {
    const lastColon = trimmed.lastIndexOf(':');
    if (lastColon <= 0) return null;
    host = trimmed.slice(0, lastColon).toLowerCase();
    portStr = trimmed.slice(lastColon + 1);
  }

  // Unwrap IPv4-mapped IPv6 addresses.
  if (host.startsWith('::ffff:')) {
    host = host.slice(7);
  }

  if (!host || !/^\d+$/.test(portStr)) return null;
  const port = Number(portStr);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

  const key = host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`;
  return { host, port, key };
}

/** True when `ip` is a valid IPv4 literal. */
export function isIpv4(ip) {
  if (typeof ip !== 'string') return false;
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d+$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

/** True when `ip` is a private, loopback, link-local, carrier-grade NAT, or reserved address. */
export function isPrivateOrReservedIp(ip) {
  if (typeof ip !== 'string' || !ip) return true;
  let clean = ip.trim().toLowerCase();
  if (clean.startsWith('::ffff:')) clean = clean.slice(7);

  if (isIpv4(clean)) {
    const [a, b] = clean.split('.').map(Number);
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (clean.includes(':')) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA fc00::/7
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    if (clean.startsWith('ff')) return true; // multicast
    return false;
  }

  // Hostnames like localhost
  if (clean === 'localhost' || clean.endsWith('.local') || clean.endsWith('.internal')) {
    return true;
  }
  return false;
}

/**
 * Summarize discovered nodes into geographic clusters, country distribution,
 * ISP/ASN breakdown, and consensus sync health.
 */
export function summarizeNodes(nodes, tipHeight = null) {
  const list = Array.isArray(nodes) ? nodes : [];
  const totalKnown = list.length;
  const reachable = list.filter((n) => n.reachable);
  const connected = list.filter((n) => n.connectedToLocal);
  const publicNodes = list.filter((n) => !n.isPrivate);
  const privateNodes = list.filter((n) => n.isPrivate);

  const synced =
    tipHeight !== null && Number.isFinite(Number(tipHeight))
      ? reachable.filter(
          (n) =>
            Number.isFinite(Number(n.height)) && Math.abs(Number(n.height) - Number(tipHeight)) <= 2
        )
      : reachable;

  const rtts = reachable
    .map((n) => Number(n.rttMs))
    .filter((v) => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  const medianRttMs = rtts.length > 0 ? percentile(rtts, 0.5) : null;

  // Country distribution (prefer reachable nodes if any exist, otherwise all public known nodes).
  const geoPool = reachable.filter((n) => !n.isPrivate).length > 0
    ? reachable.filter((n) => !n.isPrivate)
    : publicNodes;

  /** @type {Map<string, any>} */
  const countryMap = new Map();
  /** @type {Map<string, any>} */
  const orgMap = new Map();
  /** @type {Map<string, any>} */
  const clusterMap = new Map();

  let geolocatedCount = 0;

  for (const node of list) {
    const geo = node.geo;
    if (!geo || !geo.countryCode) continue;
    geolocatedCount += 1;

    // Only count in the primary distribution if part of geoPool.
    const inPool = geoPool.includes(node);
    if (inPool) {
      const code = geo.countryCode.toUpperCase();
      const existing = countryMap.get(code) ?? {
        countryCode: code,
        country: geo.country || code,
        count: 0,
        reachableCount: 0,
        cities: new Set()
      };
      existing.count += 1;
      if (node.reachable) existing.reachableCount += 1;
      if (geo.city) existing.cities.add(geo.city);
      countryMap.set(code, existing);

      const orgName = geo.org || geo.isp || 'Unknown network';
      const orgEntry = orgMap.get(orgName) ?? {
        org: orgName,
        asn: geo.asn ?? null,
        count: 0,
        reachableCount: 0
      };
      orgEntry.count += 1;
      if (node.reachable) orgEntry.reachableCount += 1;
      orgMap.set(orgName, orgEntry);
    }

    if (Number.isFinite(Number(geo.lat)) && Number.isFinite(Number(geo.lon))) {
      // Cluster markers within ~0.5 deg grid so nodes in the same metro area aggregate cleanly.
      const latKey = Math.round(Number(geo.lat) * 2) / 2;
      const lonKey = Math.round(Number(geo.lon) * 2) / 2;
      const key = `${latKey},${lonKey}`;
      const cluster = clusterMap.get(key) ?? {
        id: key,
        lat: Number(geo.lat),
        lon: Number(geo.lon),
        city: geo.city || '',
        region: geo.region || '',
        country: geo.country || geo.countryCode,
        countryCode: geo.countryCode,
        count: 0,
        reachableCount: 0,
        nodes: []
      };
      cluster.count += 1;
      if (node.reachable) cluster.reachableCount += 1;
      cluster.nodes.push({
        addr: node.addr,
        reachable: Boolean(node.reachable),
        height: node.height ?? null,
        rttMs: node.rttMs ?? null,
        org: geo.org || geo.isp || null
      });
      clusterMap.set(key, cluster);
    }
  }

  const poolSize = Math.max(1, geoPool.filter((n) => n.geo?.countryCode).length);
  const countries = Array.from(countryMap.values())
    .map((c) => ({
      countryCode: c.countryCode,
      country: c.country,
      count: c.count,
      reachableCount: c.reachableCount,
      sharePct: (c.count / poolSize) * 100,
      cities: Array.from(c.cities).slice(0, 4)
    }))
    .sort((a, b) => b.count - a.count || a.country.localeCompare(b.country));

  const organizations = Array.from(orgMap.values())
    .map((o) => ({
      ...o,
      sharePct: (o.count / poolSize) * 100
    }))
    .sort((a, b) => b.count - a.count || a.org.localeCompare(b.org))
    .slice(0, 12);

  const clusters = Array.from(clusterMap.values()).sort(
    (a, b) => b.reachableCount - a.reachableCount || b.count - a.count
  );

  return {
    totalKnown,
    reachableCount: reachable.length,
    connectedCount: connected.length,
    syncedCount: synced.length,
    publicCount: publicNodes.length,
    privateCount: privateNodes.length,
    geolocatedCount,
    countryCount: countries.length,
    medianRttMs,
    countries,
    organizations,
    clusters
  };
}

/** Filter and downsample network node history snapshots for a given timeframe. */
export function buildNodeHistorySeries(snapshots, range = 'all') {
  const safeRange = normalizeRange(range);
  const sorted = (snapshots ?? [])
    .filter((s) => s && Number.isFinite(Number(s.ts)))
    .slice()
    .sort((a, b) => Number(a.ts) - Number(b.ts));

  if (sorted.length === 0) return [];

  const latestTs = Number(sorted[sorted.length - 1].ts);
  const windowSecs = RANGE_SECONDS[safeRange];
  const cutoffTs = windowSecs === null ? -Infinity : latestTs - windowSecs;
  const filtered = sorted.filter((s) => Number(s.ts) >= cutoffTs);

  // Downsample to at most 90 points if history grows long.
  if (filtered.length <= 90) return filtered;
  const step = Math.ceil(filtered.length / 90);
  const sampled = [];
  for (let i = 0; i < filtered.length; i += step) {
    sampled.push(filtered[i]);
  }
  if (sampled[sampled.length - 1] !== filtered[filtered.length - 1]) {
    sampled.push(filtered[filtered.length - 1]);
  }
  return sampled;
}

/** Format a TPS rate compactly and honestly for low-to-high throughput chains. */
export function formatTps(tps) {
  const n = Number(tps);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n === 0) return '0 tx/s';
  if (n < 0.001) return `${n.toFixed(5)} tx/s`;
  if (n < 0.01) return `${n.toFixed(4)} tx/s`;
  if (n < 1) return `${n.toFixed(3)} tx/s`;
  if (n < 100) return `${n.toFixed(2)} tx/s`;
  return `${n.toFixed(1)} tx/s`;
}

/** Format a short UTC axis tick label appropriate for `spanSeconds`. */
export function formatChartTime(tsSeconds, spanSeconds = 86_400) {
  const ts = Number(tsSeconds);
  if (!Number.isFinite(ts) || ts <= 0) return '—';
  const d = new Date(ts * 1000);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  if (spanSeconds <= 36 * 3_600) {
    return `${hh}:${min}`;
  }
  if (spanSeconds <= 14 * 86_400) {
    return `${mm}-${dd} ${hh}:00`;
  }
  return `${mm}-${dd}`;
}

/** Convert an ISO 3166-1 alpha-2 country code (e.g. "US") into a regional indicator flag emoji. */
export function countryFlag(code) {
  if (typeof code !== 'string' || !/^[A-Za-z]{2}$/.test(code)) return '🌐';
  const upper = code.toUpperCase();
  return String.fromCodePoint(
    0x1f1e6 + (upper.charCodeAt(0) - 65),
    0x1f1e6 + (upper.charCodeAt(1) - 65)
  );
}

const RICH_LIST_TIERS = [
  { id: '1000+', label: '≥ 1,000 XSL', minGrains: 1_000n * GRAINS_PER_XSL, maxGrains: null },
  { id: '100-1000', label: '100 – 1,000 XSL', minGrains: 100n * GRAINS_PER_XSL, maxGrains: 1_000n * GRAINS_PER_XSL },
  { id: '10-100', label: '10 – 100 XSL', minGrains: 10n * GRAINS_PER_XSL, maxGrains: 100n * GRAINS_PER_XSL },
  { id: '1-10', label: '1 – 10 XSL', minGrains: 1n * GRAINS_PER_XSL, maxGrains: 10n * GRAINS_PER_XSL },
  { id: 'lt1', label: '< 1 XSL', minGrains: 0n, maxGrains: 1n * GRAINS_PER_XSL }
];

/** Compute a high-precision percentage `(part / total) * 100` from BigInt values. */
function bigIntPct(part, total) {
  if (total <= 0n || part <= 0n) return 0;
  // Scale by 1e6 -> 4 decimal places of percentage precision without float overflow.
  const scaled = (part * 1_000_000n) / total;
  return Number(scaled) / 10_000;
}

/**
 * Aggregate active UTXOs into a ranked rich list with supply share percentages,
 * UTXO counts, concentration KPIs, and balance tier distribution.
 *
 * Each UTXO entry should have `{ v | version, h | hash, a | amount, bh | height }`.
 */
export function buildRichList(utxos, options = {}) {
  const {
    network = null,
    tipHeight = 0,
    syncedHeight = 0,
    pruned = false,
    prunedBelowHeight = 0,
    verboseUnsupported = false,
    limit = 100
  } = options;

  const normalizedNet = normalizeNetwork(network);
  const safeTip = Math.max(0, Number(tipHeight) || 0);
  const safeSynced = Math.max(0, Number(syncedHeight) || 0);
  const safeLimit = Math.max(1, Math.min(500, Math.trunc(Number(limit) || 100)));

  /** @type {Map<string, { version: number, hash: string, balance: bigint, utxoCount: number, lastActiveHeight: number }>} */
  const byAddr = new Map();
  let totalUtxos = 0;
  let totalBalance = 0n;

  for (const item of utxos ?? []) {
    if (!item) continue;
    const version = Number(item.v ?? item.version);
    const hash = String(item.h ?? item.hash ?? '').toLowerCase();
    const amount = asBigInt(item.a ?? item.amount);
    const height = Math.max(0, Number(item.bh ?? item.height) || 0);
    if ((version !== 1 && version !== 2) || !hash || amount === null || amount <= 0n) continue;

    totalUtxos += 1;
    totalBalance += amount;

    const key = `${version}:${hash}`;
    let acc = byAddr.get(key);
    if (!acc) {
      acc = { version, hash, balance: 0n, utxoCount: 0, lastActiveHeight: height };
      byAddr.set(key, acc);
    }
    acc.balance += amount;
    acc.utxoCount += 1;
    if (height > acc.lastActiveHeight) acc.lastActiveHeight = height;
  }

  const ranked = Array.from(byAddr.values()).sort((a, b) => {
    if (a.balance !== b.balance) return b.balance > a.balance ? 1 : -1;
    if (a.utxoCount !== b.utxoCount) return b.utxoCount - a.utxoCount;
    return a.hash.localeCompare(b.hash);
  });

  const expectedSupply = circulatingSupplyGrains(safeSynced) ?? 0n;
  const supplyDenominator = totalBalance > expectedSupply ? totalBalance : expectedSupply;

  let top10Balance = 0n;
  let top50Balance = 0n;
  let top100Balance = 0n;
  let multisigAddresses = 0;
  let multisigBalance = 0n;

  const tierAcc = RICH_LIST_TIERS.map((t) => ({
    id: t.id,
    label: t.label,
    addresses: 0,
    balance: 0n
  }));

  for (let i = 0; i < ranked.length; i += 1) {
    const row = ranked[i];
    if (i < 10) top10Balance += row.balance;
    if (i < 50) top50Balance += row.balance;
    if (i < 100) top100Balance += row.balance;
    if (row.version === 2) {
      multisigAddresses += 1;
      multisigBalance += row.balance;
    }
    for (let t = 0; t < RICH_LIST_TIERS.length; t += 1) {
      const tier = RICH_LIST_TIERS[t];
      if (row.balance >= tier.minGrains && (tier.maxGrains === null || row.balance < tier.maxGrains)) {
        tierAcc[t].addresses += 1;
        tierAcc[t].balance += row.balance;
        break;
      }
    }
  }

  const fundedAddresses = ranked.length;
  const medianBalance =
    fundedAddresses === 0
      ? 0n
      : fundedAddresses % 2 === 1
        ? ranked[Math.floor(fundedAddresses / 2)].balance
        : (ranked[fundedAddresses / 2 - 1].balance + ranked[fundedAddresses / 2].balance) / 2n;
  const avgBalance = fundedAddresses > 0 ? totalBalance / BigInt(fundedAddresses) : 0n;

  let runningBalance = 0n;
  const entries = ranked.slice(0, safeLimit).map((row, idx) => {
    runningBalance += row.balance;
    const legacy = formatAddressLegacy(row.version, row.hash);
    const bech32m = normalizedNet ? formatAddressBech32m(normalizedNet, row.version, row.hash) : null;
    return {
      rank: idx + 1,
      address: bech32m ?? legacy,
      bech32m,
      legacy,
      version: row.version,
      hash: row.hash,
      balanceGrains: row.balance.toString(),
      supplyPct: bigIntPct(row.balance, supplyDenominator),
      cumulativePct: bigIntPct(runningBalance, supplyDenominator),
      utxoCount: row.utxoCount,
      lastActiveHeight: row.lastActiveHeight
    };
  });

  const tiers = tierAcc.map((t) => ({
    id: t.id,
    label: t.label,
    addresses: t.addresses,
    balanceGrains: t.balance.toString(),
    sharePct: bigIntPct(t.balance, supplyDenominator)
  }));

  const complete = !pruned && !verboseUnsupported && safeSynced >= safeTip;
  const progressPct =
    safeTip === 0 ? 100 : Math.min(100, Math.max(0, (safeSynced / safeTip) * 100));

  return {
    status: {
      syncedHeight: safeSynced,
      tipHeight: safeTip,
      complete,
      progressPct,
      pruned: Boolean(pruned),
      prunedBelowHeight: Math.max(0, Number(prunedBelowHeight) || 0),
      verboseUnsupported: Boolean(verboseUnsupported)
    },
    summary: {
      fundedAddresses,
      singleKeyAddresses: fundedAddresses - multisigAddresses,
      multisigAddresses,
      multisigBalanceGrains: multisigBalance.toString(),
      multisigSharePct: bigIntPct(multisigBalance, supplyDenominator),
      totalUtxos,
      totalBalanceGrains: totalBalance.toString(),
      circulatingSupplyGrains: supplyDenominator.toString(),
      top10SharePct: bigIntPct(top10Balance, supplyDenominator),
      top50SharePct: bigIntPct(top50Balance, supplyDenominator),
      top100SharePct: bigIntPct(top100Balance, supplyDenominator),
      medianBalanceGrains: medianBalance.toString(),
      avgBalanceGrains: avgBalance.toString()
    },
    tiers,
    entries
  };
}

/**
 * Inspect a single decoded transaction (from `/api/tx/[id]` or `get_block(verbose: true)`)
 * and decipher whether it matches a mining pool payout transaction.
 *
 * Pool payout heuristic:
 * - Non-coinbase transaction
 * - Spends at least 1 coinbase output (`tx_index === 0`)
 * - Pays at least 3 distinct external recipient addresses (addresses not present in inputs)
 */
export function classifyPoolPayoutTx(tx, { network = null } = {}) {
  if (!tx || tx.is_coinbase) return null;
  const inputs = Array.isArray(tx.inputs) ? tx.inputs : [];
  const outputs = Array.isArray(tx.outputs) ? tx.outputs : [];
  if (inputs.length === 0 || outputs.length < 3) return null;

  const inputAddrSet = new Set();
  const coinbaseHeights = [];
  let coinbaseInputCount = 0;
  let coinbaseInputGrains = 0n;
  let nonCoinbaseInputCount = 0;
  let nonCoinbaseInputGrains = 0n;

  for (const inp of inputs) {
    if (!inp) continue;
    const isCb = Number(inp.tx_index) === 0;
    const amt = asBigInt(inp.amount) ?? 0n;
    const v = Number(inp.addr_version);
    const h = typeof inp.addr_hash === 'string' ? inp.addr_hash.toLowerCase() : '';
    if ((v === 1 || v === 2) && h) inputAddrSet.add(`${v}:${h}`);
    else if (typeof inp.address === 'string' && inp.address) inputAddrSet.add(inp.address.toLowerCase());

    if (isCb) {
      coinbaseInputCount += 1;
      coinbaseInputGrains += amt;
      if (Number.isFinite(Number(inp.height))) coinbaseHeights.push(Number(inp.height));
    } else {
      nonCoinbaseInputCount += 1;
      nonCoinbaseInputGrains += amt;
    }
  }

  if (coinbaseInputCount === 0) return null;

  const normalizedNet = normalizeNetwork(network);
  const externalRecipients = new Map();
  let totalOutGrains = 0n;
  let externalOutGrains = 0n;
  let selfChangeGrains = 0n;

  for (const out of outputs) {
    if (!out) continue;
    const amt = asBigInt(out.amount) ?? 0n;
    if (amt <= 0n) continue;
    totalOutGrains += amt;

    const v = Number(out.addr_version);
    const h = typeof out.addr_hash === 'string' ? out.addr_hash.toLowerCase() : '';
    const key = (v === 1 || v === 2) && h ? `${v}:${h}` : String(out.address ?? '').toLowerCase();
    const isSelf = key && inputAddrSet.has(key);
    if (isSelf) {
      selfChangeGrains += amt;
      continue;
    }
    externalOutGrains += amt;
    const prev = externalRecipients.get(key) ?? {
      version: v === 1 || v === 2 ? v : 1,
      hash: h,
      address:
        (v === 1 || v === 2) && h
          ? ((normalizedNet ? formatAddressBech32m(normalizedNet, v, h) : null) ??
            formatAddressLegacy(v, h))
          : String(out.address ?? ''),
      legacy: (v === 1 || v === 2) && h ? formatAddressLegacy(v, h) : String(out.address ?? ''),
      amountGrains: 0n
    };
    prev.amountGrains += amt;
    externalRecipients.set(key, prev);
  }

  if (externalRecipients.size < 3) return null;

  coinbaseHeights.sort((a, b) => a - b);
  const txHeight =
    tx.block_height !== null && tx.block_height !== undefined && Number.isFinite(Number(tx.block_height))
      ? Number(tx.block_height)
      : null;

  const lags =
    txHeight !== null
      ? coinbaseHeights.map((h) => Math.max(0, txHeight - h))
      : [];
  const minLag = lags.length > 0 ? Math.min(...lags) : null;
  const maxLag = lags.length > 0 ? Math.max(...lags) : null;
  const avgLag = lags.length > 0 ? lags.reduce((s, x) => s + x, 0) / lags.length : null;

  const recipients = Array.from(externalRecipients.values())
    .sort((a, b) => (b.amountGrains > a.amountGrains ? 1 : b.amountGrains < a.amountGrains ? -1 : 0))
    .map((r) => ({
      version: r.version,
      hash: r.hash,
      address: r.address,
      legacy: r.legacy,
      amountGrains: r.amountGrains.toString(),
      sharePct: bigIntPct(r.amountGrains, externalOutGrains)
    }));

  const countBig = BigInt(recipients.length);
  const avgPayoutGrains = countBig > 0n ? externalOutGrains / countBig : 0n;
  const maxPayoutGrains = recipients.length > 0 ? recipients[0].amountGrains : '0';
  const minPayoutGrains = recipients.length > 0 ? recipients[recipients.length - 1].amountGrains : '0';
  const feeGrains = asBigInt(tx.fee) ?? 0n;

  const pattern =
    coinbaseInputCount > 1 && inputAddrSet.size === 1
      ? 'Batched static-address pool payout'
      : nonCoinbaseInputCount > 0 && inputAddrSet.size > 1
        ? 'Rotating-address pool payout (with change carry-over)'
        : coinbaseInputCount > 1
          ? 'Batched rotating-address pool payout'
          : 'Single-block pool payout';

  return {
    pattern,
    coinbaseInputCount,
    coinbaseInputGrains: coinbaseInputGrains.toString(),
    nonCoinbaseInputCount,
    nonCoinbaseInputGrains: nonCoinbaseInputGrains.toString(),
    coinbaseHeights,
    minCoinbaseHeight: coinbaseHeights[0] ?? null,
    maxCoinbaseHeight: coinbaseHeights[coinbaseHeights.length - 1] ?? null,
    recipientCount: recipients.length,
    totalOutGrains: totalOutGrains.toString(),
    externalOutGrains: externalOutGrains.toString(),
    selfChangeGrains: selfChangeGrains.toString(),
    avgPayoutGrains: avgPayoutGrains.toString(),
    minPayoutGrains,
    maxPayoutGrains,
    feeGrains: feeGrains.toString(),
    minLagBlocks: minLag,
    maxLagBlocks: maxLag,
    avgLagBlocks: avgLag,
    recipients
  };
}

/** Disjoint-set (Union-Find) helper for clustering related miner/pool addresses. */
function createUnionFind() {
  /** @type {Map<string, string>} */
  const parent = new Map();
  function find(x) {
    if (!parent.has(x)) {
      parent.set(x, x);
      return x;
    }
    let root = x;
    while (parent.get(root) !== root) {
      root = parent.get(root);
    }
    let curr = x;
    while (curr !== root) {
      const next = parent.get(curr);
      parent.set(curr, root);
      curr = next;
    }
    return root;
  }
  function union(a, b) {
    if (!a || !b) return;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      if (ra < rb) parent.set(rb, ra);
      else parent.set(ra, rb);
    }
  }
  return { find, union };
}

/**
 * Compute comprehensive mining analytics from confirmed coinbase records,
 * coinbase-spending transactions, and the active UTXO set.
 *
 * Identifies mining pools vs solo miners purely from on-chain behavior:
 * 1. Direct coinbase-funded fan-out payouts (>= 3 distinct external recipients)
 * 2. Multi-output coinbase splits (>= 3 distinct coinbase recipients)
 * 3. Common-Input-Ownership (CIOH) + payout change carry-over linking rotating-address pools
 * 4. Shared payout recipient overlap (>= 2 shared miners across pool payout txs)
 */
export function buildMiningAnalytics(
  { coinbases = [], spends = [], utxos = [] },
  options = {}
) {
  const {
    network = null,
    range = 'all',
    tipHeight = 0,
    syncedHeight = 0,
    coinbaseMaturity = 24,
    latestHashrate = null,
    pruned = false,
    prunedBelowHeight = 0,
    verboseUnsupported = false,
    entityLimit = 40,
    payoutLimit = 30
  } = options;

  const safeRange = normalizeRange(range);
  const normalizedNet = normalizeNetwork(network);
  const safeTip = Math.max(0, Number(tipHeight) || 0);
  const safeSynced = Math.max(0, Number(syncedHeight) || 0);
  const maturity = Math.max(1, Number(coinbaseMaturity) || 24);

  const sortedCoinbases = (coinbases ?? [])
    .filter((c) => c && Number(c.h) > 0)
    .slice()
    .sort((a, b) => Number(a.h) - Number(b.h));

  const sortedSpends = (spends ?? [])
    .filter((s) => s && Number(s.bh) > 0)
    .slice()
    .sort((a, b) => Number(a.bh) - Number(b.bh));

  const uf = createUnionFind();

  // Register every coinbase address in the union-find and count blocks per address.
  /** @type {Map<number, any>} */
  const cbByHeight = new Map();
  /** @type {Map<string, number>} */
  const rawAddrBlockCount = new Map();
  /** @type {Set<string>} */
  const directPoolAddrs = new Set();

  for (const cb of sortedCoinbases) {
    cbByHeight.set(Number(cb.h), cb);
    const key = cb.addr;
    if (key) {
      uf.find(key);
      rawAddrBlockCount.set(key, (rawAddrBlockCount.get(key) ?? 0) + 1);
    }
    if (Number(cb.outCount) >= 3 && key) {
      directPoolAddrs.add(key);
    }
  }

  // Track which pool payout tx outputs were later spent as inputs to another pool payout tx
  // (retroactively identifying pool change carry-over outputs!).
  /** @type {Set<string>} */
  const spentPoolChangeKeys = new Set();
  /** @type {Map<string, any>} */
  const payoutByTxid = new Map();
  const poolPayoutTxs = [];

  for (const sp of sortedSpends) {
    const inAddrs = Array.isArray(sp.inAddrs) ? sp.inAddrs.filter(Boolean) : [];
    // Common-Input-Ownership: addresses co-spent in the same coinbase-spending tx belong to the same entity.
    for (let i = 1; i < inAddrs.length; i += 1) {
      uf.union(inAddrs[0], inAddrs[i]);
    }

    if (sp.isPoolPayout) {
      poolPayoutTxs.push(sp);
      if (sp.txid) payoutByTxid.set(sp.txid, sp);
      for (const a of inAddrs) directPoolAddrs.add(a);
      // Link any prior pool payout whose change output was carried into this payout.
      if (Array.isArray(sp.changeFromTxids)) {
        for (const prevTxid of sp.changeFromTxids) {
          const prev = payoutByTxid.get(prevTxid);
          const prevAddr = prev?.inAddrs?.[0];
          if (prevAddr && inAddrs[0]) uf.union(prevAddr, inAddrs[0]);
        }
      }
      if (Array.isArray(sp.changeOutpoints)) {
        for (const opKey of sp.changeOutpoints) spentPoolChangeKeys.add(opKey);
      }
    }
  }

  // Link rotating-address pool payouts that share a strong majority of payout recipients.
  // Never merge distinct multi-block static pool addresses via recipient overlap alone
  // (miners may legitimately point hashpower at two different pools).
  /** @type {Set<string>} */
  const staticMultiBlockRoots = new Set();
  for (const [addr, count] of rawAddrBlockCount.entries()) {
    if (count >= 2 && directPoolAddrs.has(addr)) {
      staticMultiBlockRoots.add(uf.find(addr));
    }
  }

  /** @type {Array<{ seed: string, recipSet: Set<string> }>} */
  const rotatingPayoutProfiles = [];
  for (const sp of poolPayoutTxs) {
    const seedAddr = sp.inAddrs?.[0];
    if (!seedAddr || !Array.isArray(sp.outputs)) continue;
    const seedRoot = uf.find(seedAddr);
    if (staticMultiBlockRoots.has(seedRoot)) continue;

    const recipSet = new Set();
    for (const out of sp.outputs) {
      recipSet.add(`${out.v}:${out.h}`);
    }
    if (recipSet.size < 3) continue;

    for (const prev of rotatingPayoutProfiles) {
      const prevRoot = uf.find(prev.seed);
      if (prevRoot === uf.find(seedAddr)) continue;
      let shared = 0;
      for (const r of recipSet) {
        if (prev.recipSet.has(r)) shared += 1;
      }
      const unionSize = recipSet.size + prev.recipSet.size - shared;
      const jaccard = unionSize > 0 ? shared / unionSize : 0;
      if ((shared >= 3 && jaccard >= 0.35) || (shared >= 2 && jaccard >= 0.5)) {
        uf.union(seedAddr, prev.seed);
      }
    }
    rotatingPayoutProfiles.push({ seed: seedAddr, recipSet });
  }

  // Determine all cluster roots that belong to mining pools.
  /** @type {Set<string>} */
  const poolRoots = new Set();
  for (const addr of directPoolAddrs) {
    poolRoots.add(uf.find(addr));
  }

  // Build entity metadata across the FULL chain (so treasury & cluster identity are complete).
  /** @type {Map<string, any>} */
  const entities = new Map();
  function getEntity(addrKey) {
    const root = uf.find(addrKey);
    let ent = entities.get(root);
    if (!ent) {
      ent = {
        id: root,
        isPool: poolRoots.has(root),
        addresses: new Set(),
        addrBlockCounts: new Map(),
        allBlocks: 0,
        windowBlocks: 0,
        allMinedGrains: 0n,
        windowMinedGrains: 0n,
        windowFeesGrains: 0n,
        treasuryGrains: 0n,
        matureTreasuryGrains: 0n,
        immatureTreasuryGrains: 0n,
        untouchedCbGrains: 0n,
        treasuryUtxos: 0,
        payoutCount: 0,
        payoutRecipientsSum: 0,
        payoutDistributedGrains: 0n,
        payoutLags: [],
        lastBlockHeight: 0,
        lastBlockTs: 0,
        firstBlockHeight: Infinity
      };
      entities.set(root, ent);
    }
    ent.addresses.add(addrKey);
    return ent;
  }

  // Determine timeframe window bounds based on latest coinbase timestamp.
  const latestCbTs =
    sortedCoinbases.length > 0 ? Number(sortedCoinbases[sortedCoinbases.length - 1].ts) : 0;
  const windowSecs = RANGE_SECONDS[safeRange];
  const cutoffTs = windowSecs === null ? -Infinity : latestCbTs - windowSecs;

  let windowTotalBlocks = 0;
  let windowPoolBlocks = 0;
  let windowSoloBlocks = 0;
  let windowImmatureBlocks = 0;
  let windowRewardGrains = 0n;
  let windowFeeGrains = 0n;
  let allPoolBlocks = 0;
  let allSoloBlocks = 0;
  const uniqueWindowCoinbaseAddrs = new Set();

  /** @type {Array<{ h: number, ts: number, isPool: boolean }>} */
  const windowBlockEvents = [];

  for (const cb of sortedCoinbases) {
    const h = Number(cb.h);
    const ts = Number(cb.ts) || 0;
    const reward = asBigInt(cb.a) ?? BLOCK_REWARD_GRAINS;
    const fee = asBigInt(cb.fee) ?? 0n;
    const addrKey = cb.addr;
    if (!addrKey) continue;

    const ent = getEntity(addrKey);
    ent.allBlocks += 1;
    ent.allMinedGrains += reward;
    ent.addrBlockCounts.set(addrKey, (ent.addrBlockCounts.get(addrKey) ?? 0) + 1);
    if (h > ent.lastBlockHeight) {
      ent.lastBlockHeight = h;
      ent.lastBlockTs = ts;
    }
    if (h < ent.firstBlockHeight) ent.firstBlockHeight = h;

    if (ent.isPool) allPoolBlocks += 1;
    else allSoloBlocks += 1;

    if (ts >= cutoffTs) {
      windowTotalBlocks += 1;
      windowRewardGrains += reward;
      windowFeeGrains += fee;
      ent.windowBlocks += 1;
      ent.windowMinedGrains += reward;
      ent.windowFeesGrains += fee;
      uniqueWindowCoinbaseAddrs.add(addrKey);
      if (ent.isPool) windowPoolBlocks += 1;
      else windowSoloBlocks += 1;
      if (safeSynced + 1 < h + maturity) windowImmatureBlocks += 1;
      windowBlockEvents.push({ h, ts, isPool: ent.isPool });
    }
  }

  // Attribute active UTXOs to miner treasuries and measure untouched coinbase HODL rate.
  let totalSupplyActive = 0n;
  let totalUntouchedCbGrains = 0n;
  let totalUntouchedCbUtxos = 0;
  let poolTreasuryGrains = 0n;
  let poolMatureGrains = 0n;
  let poolImmatureGrains = 0n;
  let soloTreasuryGrains = 0n;
  let soloMatureGrains = 0n;
  let soloImmatureGrains = 0n;

  for (const u of utxos ?? []) {
    if (!u) continue;
    const v = Number(u.v ?? u.version);
    const h = String(u.h ?? u.hash ?? '').toLowerCase();
    const amt = asBigInt(u.a ?? u.amount);
    const bh = Math.max(0, Number(u.bh ?? u.height) || 0);
    const isCb = Boolean(u.cb);
    if ((v !== 1 && v !== 2) || !h || amt === null || amt <= 0n) continue;

    totalSupplyActive += amt;
    if (isCb) {
      totalUntouchedCbGrains += amt;
      totalUntouchedCbUtxos += 1;
    }

    const addrKey = `${v}:${h}`;
    const root = uf.find(addrKey);
    const ent = entities.get(root);
    if (!ent) continue;

    const isImmature = isCb && safeSynced + 1 < bh + maturity;
    ent.treasuryGrains += amt;
    ent.treasuryUtxos += 1;
    if (isImmature) ent.immatureTreasuryGrains += amt;
    else ent.matureTreasuryGrains += amt;
    if (isCb) ent.untouchedCbGrains += amt;

    if (ent.isPool) {
      poolTreasuryGrains += amt;
      if (isImmature) poolImmatureGrains += amt;
      else poolMatureGrains += amt;
    } else {
      soloTreasuryGrains += amt;
      if (isImmature) soloImmatureGrains += amt;
      else soloMatureGrains += amt;
    }
  }

  // Process coinbase spends and deciphered pool payout transactions.
  const allSpendLags = [];
  const poolPayoutLags = [];
  const uniquePoolMinersPaid = new Set();
  let totalPoolDistributedGrains = 0n;
  let windowPoolPayoutCount = 0;
  let windowPoolDistributedGrains = 0n;
  const decipheredPayouts = [];

  function formatAddrKey(key) {
    const [vStr, hash] = String(key ?? '').split(':');
    const v = Number(vStr);
    if ((v !== 1 && v !== 2) || !hash) return { version: 1, hash: '', address: key, legacy: key };
    const legacy = formatAddressLegacy(v, hash);
    const bech32m = normalizedNet ? formatAddressBech32m(normalizedNet, v, hash) : null;
    return { version: v, hash, address: bech32m ?? legacy, bech32m, legacy };
  }

  for (const sp of sortedSpends) {
    const bh = Number(sp.bh);
    const ts = Number(sp.ts) || 0;
    const cbHeights = Array.isArray(sp.cbHeights) ? sp.cbHeights : [];
    const lags = cbHeights.map((ch) => Math.max(0, bh - Number(ch)));
    for (const l of lags) allSpendLags.push(l);

    if (!sp.isPoolPayout) continue;

    const seedAddr = sp.inAddrs?.[0];
    const ent = seedAddr ? entities.get(uf.find(seedAddr)) : null;
    const outputs = Array.isArray(sp.outputs) ? sp.outputs : [];
    const totalOut = asBigInt(sp.totalOut) ?? 0n;
    const fee = asBigInt(sp.fee) ?? 0n;

    let minerOutGrains = 0n;
    let changeOutGrains = 0n;
    const formattedRecipients = [];
    for (const out of outputs) {
      const amt = asBigInt(out.a) ?? 0n;
      const opKey = `${bh}:${sp.txIndex ?? 0}:${out.idx ?? 0}`;
      const isChange = spentPoolChangeKeys.has(opKey) || Boolean(out.self);
      if (isChange) {
        changeOutGrains += amt;
      } else {
        minerOutGrains += amt;
        uniquePoolMinersPaid.add(`${out.v}:${out.h}`);
      }
      const fmt = formatAddrKey(`${out.v}:${out.h}`);
      formattedRecipients.push({
        version: fmt.version,
        hash: fmt.hash,
        address: fmt.address,
        legacy: fmt.legacy,
        amountGrains: amt.toString(),
        isPoolChange: isChange
      });
    }

    const denom = minerOutGrains > 0n ? minerOutGrains : totalOut;
    const recipientsWithShare = formattedRecipients
      .map((r) => ({
        ...r,
        sharePct: bigIntPct(BigInt(r.amountGrains), denom)
      }))
      .sort((a, b) => {
        if (a.isPoolChange !== b.isPoolChange) return a.isPoolChange ? 1 : -1;
        const ba = BigInt(a.amountGrains);
        const bb = BigInt(b.amountGrains);
        return bb > ba ? 1 : bb < ba ? -1 : 0;
      });

    const minersPaidCount = recipientsWithShare.filter((r) => !r.isPoolChange).length;
    const avgLag = lags.length > 0 ? lags.reduce((s, x) => s + x, 0) / lags.length : null;
    const minLag = lags.length > 0 ? Math.min(...lags) : null;
    for (const l of lags) poolPayoutLags.push(l);

    totalPoolDistributedGrains += minerOutGrains;
    if (ts >= cutoffTs) {
      windowPoolPayoutCount += 1;
      windowPoolDistributedGrains += minerOutGrains;
    }

    if (ent) {
      ent.payoutCount += 1;
      ent.payoutRecipientsSum += minersPaidCount;
      ent.payoutDistributedGrains += minerOutGrains;
      if (avgLag !== null) ent.payoutLags.push(avgLag);
    }

    const avgPerMiner =
      minersPaidCount > 0 ? (minerOutGrains / BigInt(minersPaidCount)).toString() : '0';

    decipheredPayouts.push({
      txid: sp.txid,
      blockHeight: bh,
      timestamp: ts,
      poolId: ent?.id ?? seedAddr ?? '',
      poolAddress: formatAddrKey(seedAddr).address,
      poolRotating: (ent?.addresses.size ?? 1) > 1,
      coinbaseCount: Number(sp.cbCount) || cbHeights.length,
      changeInputCount: Number(sp.nonCbCount) || 0,
      coinbaseHeights: cbHeights,
      minCoinbaseHeight: cbHeights.length > 0 ? Math.min(...cbHeights) : null,
      maxCoinbaseHeight: cbHeights.length > 0 ? Math.max(...cbHeights) : null,
      minersPaid: minersPaidCount,
      changeOutputs: recipientsWithShare.length - minersPaidCount,
      totalOutGrains: totalOut.toString(),
      distributedGrains: minerOutGrains.toString(),
      changeGrains: changeOutGrains.toString(),
      avgPayoutGrains: avgPerMiner,
      feeGrains: fee.toString(),
      bytes: Number(sp.bytes) || 0,
      minLagBlocks: minLag,
      avgLagBlocks: avgLag,
      recipients: recipientsWithShare
    });
  }

  // Finalize ranked mining entities & compute Nakamoto coefficient.
  const expectedSupply = circulatingSupplyGrains(safeSynced) ?? 0n;
  const supplyDenom = totalSupplyActive > expectedSupply ? totalSupplyActive : expectedSupply;
  const totalTreasuryGrains = poolTreasuryGrains + soloTreasuryGrains;

  const formattedEntities = Array.from(entities.values())
    .map((ent) => {
      // Pick the address with the most mined blocks (tie-break by lexicographic order) as primary display address.
      let primaryKey = ent.id;
      let bestCount = -1;
      for (const [ak, cnt] of ent.addrBlockCounts.entries()) {
        if (cnt > bestCount || (cnt === bestCount && ak < primaryKey)) {
          bestCount = cnt;
          primaryKey = ak;
        }
      }
      const fmt = formatAddrKey(primaryKey);
      const windowSharePct = windowTotalBlocks > 0 ? (ent.windowBlocks / windowTotalBlocks) * 100 : 0;
      const allSharePct =
        sortedCoinbases.length > 0 ? (ent.allBlocks / sortedCoinbases.length) * 100 : 0;
      const estHashrate =
        latestHashrate !== null && Number.isFinite(Number(latestHashrate)) && windowTotalBlocks > 0
          ? Number(latestHashrate) * (ent.windowBlocks / windowTotalBlocks)
          : null;
      const retentionPct = bigIntPct(ent.treasuryGrains, ent.allMinedGrains);
      const avgRecipients =
        ent.payoutCount > 0 ? ent.payoutRecipientsSum / ent.payoutCount : null;
      const medianPayoutLag =
        ent.payoutLags.length > 0
          ? percentile(ent.payoutLags.slice().sort((a, b) => a - b), 0.5)
          : null;

      return {
        id: ent.id,
        type: ent.isPool ? 'pool' : 'solo',
        rotating: ent.addresses.size > 1,
        addressCount: ent.addresses.size,
        address: fmt.address,
        bech32m: fmt.bech32m,
        legacy: fmt.legacy,
        version: fmt.version,
        windowBlocks: ent.windowBlocks,
        allBlocks: ent.allBlocks,
        windowSharePct,
        allSharePct,
        estHashrate,
        windowMinedGrains: ent.windowMinedGrains.toString(),
        allMinedGrains: ent.allMinedGrains.toString(),
        treasuryGrains: ent.treasuryGrains.toString(),
        matureTreasuryGrains: ent.matureTreasuryGrains.toString(),
        immatureTreasuryGrains: ent.immatureTreasuryGrains.toString(),
        treasurySupplyPct: bigIntPct(ent.treasuryGrains, supplyDenom),
        treasuryUtxos: ent.treasuryUtxos,
        retentionPct,
        payoutCount: ent.payoutCount,
        avgRecipients,
        medianPayoutLag,
        lastBlockHeight: ent.lastBlockHeight,
        lastBlockTs: ent.lastBlockTs
      };
    })
    .sort((a, b) => {
      if (b.windowBlocks !== a.windowBlocks) return b.windowBlocks - a.windowBlocks;
      if (b.allBlocks !== a.allBlocks) return b.allBlocks - a.allBlocks;
      const ta = BigInt(a.treasuryGrains);
      const tb = BigInt(b.treasuryGrains);
      if (tb !== ta) return tb > ta ? 1 : -1;
      return a.id.localeCompare(b.id);
    });

  // Assign stable human-readable labels to detected pools ("Pool #1", "Pool #2", ...).
  let poolNum = 0;
  /** @type {Map<string, string>} */
  const poolLabels = new Map();
  for (const ent of formattedEntities) {
    if (ent.type === 'pool') {
      poolNum += 1;
      const label = `Pool #${poolNum}`;
      ent.label = label;
      poolLabels.set(ent.id, label);
    } else {
      ent.label = null;
    }
  }

  for (const p of decipheredPayouts) {
    p.poolLabel = poolLabels.get(p.poolId) ?? 'Mining Pool';
  }

  // Nakamoto coefficient (minimum entities needed to exceed 50% of blocks in selected window).
  let nakamoto = 0;
  if (windowTotalBlocks > 0) {
    const byWindow = formattedEntities
      .filter((e) => e.windowBlocks > 0)
      .sort((a, b) => b.windowBlocks - a.windowBlocks);
    let acc = 0;
    for (const e of byWindow) {
      acc += e.windowBlocks;
      nakamoto += 1;
      if (acc * 2 > windowTotalBlocks) break;
    }
  }

  // Build time-series of Pool vs Solo block share across the selected window.
  let trendPoints = [];
  let trendSpanSeconds = 0;
  let trendBucketSeconds = 3_600;
  if (windowBlockEvents.length >= 2) {
    const firstTs = windowBlockEvents[0].ts;
    const lastTs = windowBlockEvents[windowBlockEvents.length - 1].ts;
    trendSpanSeconds = Math.max(0, lastTs - firstTs);
    trendBucketSeconds = chooseBucketSeconds(trendSpanSeconds, 48);
    const firstB = Math.floor(firstTs / trendBucketSeconds) * trendBucketSeconds;
    const lastB = Math.floor(lastTs / trendBucketSeconds) * trendBucketSeconds;
    /** @type {Map<number, { ts: number, endTs: number, blocks: number, poolBlocks: number, soloBlocks: number }>} */
    const bucketMap = new Map();
    for (let t = firstB; t <= lastB; t += trendBucketSeconds) {
      bucketMap.set(t, { ts: t, endTs: t + trendBucketSeconds, blocks: 0, poolBlocks: 0, soloBlocks: 0 });
    }
    for (const ev of windowBlockEvents) {
      const key = Math.floor(ev.ts / trendBucketSeconds) * trendBucketSeconds;
      let b = bucketMap.get(key);
      if (!b) {
        b = { ts: key, endTs: key + trendBucketSeconds, blocks: 0, poolBlocks: 0, soloBlocks: 0 };
        bucketMap.set(key, b);
      }
      b.blocks += 1;
      if (ev.isPool) b.poolBlocks += 1;
      else b.soloBlocks += 1;
    }
    trendPoints = Array.from(bucketMap.values())
      .sort((a, b) => a.ts - b.ts)
      .map((b) => ({
        ts: b.ts,
        endTs: b.endTs,
        blocks: b.blocks,
        poolBlocks: b.poolBlocks,
        soloBlocks: b.soloBlocks,
        poolSharePct: b.blocks > 0 ? (b.poolBlocks / b.blocks) * 100 : null,
        soloSharePct: b.blocks > 0 ? (b.soloBlocks / b.blocks) * 100 : null
      }));
  }

  allSpendLags.sort((a, b) => a - b);
  poolPayoutLags.sort((a, b) => a - b);

  const poolSharePct = windowTotalBlocks > 0 ? (windowPoolBlocks / windowTotalBlocks) * 100 : 0;
  const soloSharePct = windowTotalBlocks > 0 ? (windowSoloBlocks / windowTotalBlocks) * 100 : 0;
  const allTotalBlocks = allPoolBlocks + allSoloBlocks;
  const allPoolSharePct = allTotalBlocks > 0 ? (allPoolBlocks / allTotalBlocks) * 100 : 0;

  const activePools = formattedEntities.filter((e) => e.type === 'pool' && e.windowBlocks > 0).length;
  const activeSolo = formattedEntities.filter((e) => e.type === 'solo' && e.windowBlocks > 0).length;
  const totalPools = formattedEntities.filter((e) => e.type === 'pool').length;
  const totalSolo = formattedEntities.filter((e) => e.type === 'solo').length;

  const complete = !pruned && !verboseUnsupported && safeSynced >= safeTip;
  const progressPct =
    safeTip === 0 ? 100 : Math.min(100, Math.max(0, (safeSynced / safeTip) * 100));

  const recentPayouts = decipheredPayouts
    .slice()
    .sort((a, b) => b.blockHeight - a.blockHeight)
    .slice(0, payoutLimit);

  return {
    range: safeRange,
    status: {
      syncedHeight: safeSynced,
      tipHeight: safeTip,
      coinbaseMaturity: maturity,
      complete,
      progressPct,
      pruned: Boolean(pruned),
      prunedBelowHeight: Math.max(0, Number(prunedBelowHeight) || 0),
      verboseUnsupported: Boolean(verboseUnsupported)
    },
    summary: {
      windowBlocks: windowTotalBlocks,
      windowPoolBlocks,
      windowSoloBlocks,
      windowImmatureBlocks,
      poolSharePct,
      soloSharePct,
      allBlocks: allTotalBlocks,
      allPoolBlocks,
      allSoloBlocks,
      allPoolSharePct,
      totalPools,
      totalSolo,
      activePools,
      activeSolo,
      uniqueWindowCoinbaseAddrs: uniqueWindowCoinbaseAddrs.size,
      nakamotoCoefficient: nakamoto,
      windowRewardGrains: windowRewardGrains.toString(),
      windowFeeGrains: windowFeeGrains.toString(),
      totalTreasuryGrains: totalTreasuryGrains.toString(),
      totalTreasurySupplyPct: bigIntPct(totalTreasuryGrains, supplyDenom),
      poolTreasuryGrains: poolTreasuryGrains.toString(),
      poolMatureGrains: poolMatureGrains.toString(),
      poolImmatureGrains: poolImmatureGrains.toString(),
      poolTreasurySupplyPct: bigIntPct(poolTreasuryGrains, supplyDenom),
      soloTreasuryGrains: soloTreasuryGrains.toString(),
      soloMatureGrains: soloMatureGrains.toString(),
      soloImmatureGrains: soloImmatureGrains.toString(),
      soloTreasurySupplyPct: bigIntPct(soloTreasuryGrains, supplyDenom),
      untouchedCoinbaseGrains: totalUntouchedCbGrains.toString(),
      untouchedCoinbaseUtxos: totalUntouchedCbUtxos,
      coinbaseHodlPct: bigIntPct(totalUntouchedCbGrains, supplyDenom),
      totalPoolPayouts: decipheredPayouts.length,
      windowPoolPayouts: windowPoolPayoutCount,
      totalPoolDistributedGrains: totalPoolDistributedGrains.toString(),
      windowPoolDistributedGrains: windowPoolDistributedGrains.toString(),
      uniquePoolMinersPaid: uniquePoolMinersPaid.size,
      medianSpendLagBlocks: allSpendLags.length > 0 ? percentile(allSpendLags, 0.5) : null,
      medianPoolPayoutLagBlocks:
        poolPayoutLags.length > 0 ? percentile(poolPayoutLags, 0.5) : null
    },
    trend: {
      bucketSeconds: trendBucketSeconds,
      spanSeconds: trendSpanSeconds,
      points: trendPoints
    },
    entities: formattedEntities.slice(0, entityLimit),
    payouts: recentPayouts
  };
}
