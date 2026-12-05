/**
 * Pure analytics aggregation, time-series bucketing, and peer geography helpers.
 *
 * Dependency-free and safe to import on both the SvelteKit server and the browser.
 */

import {
  BLOCK_REWARD_GRAINS,
  MAX_BLOCK_BYTES,
  TARGET_BLOCK_SECONDS,
  percentile,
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
