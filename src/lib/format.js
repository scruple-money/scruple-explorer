/**
 * Shared formatting and Scruple consensus math.
 *
 * These helpers are deliberately dependency-free and safe to import from both
 * the SvelteKit server (load functions, API routes) and the browser.
 */

export const GRAINS_PER_XSL = 100_000_000n;
export const BLOCK_REWARD_GRAINS = 100_000_000n;
export const DUST_FLOOR_GRAINS = 100_000n;
export const TARGET_BLOCK_SECONDS = 300;
export const ANNUAL_EMISSION_XSL = 105_120;
export const MAX_BLOCK_BYTES = 1_000_000;
export const MAX_TX_BYTES = 100_000;

const U256_MAX = (1n << 256n) - 1n;

/** Convert a JSON amount (number, string, or bigint) to a bigint when possible. */
export function asBigInt(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return BigInt(Math.trunc(value));
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return null;
    try {
      return BigInt(s);
    } catch {
      return null;
    }
  }
  return null;
}

/** Group an integer string with commas without relying on locale data. */
export function groupDigits(value) {
  const s = String(value);
  const negative = s.startsWith('-');
  const digits = negative ? s.slice(1) : s;
  let out = '';
  for (let i = 0; i < digits.length; i += 1) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits[i];
  }
  return (negative ? '-' : '') + out;
}

/**
 * Format grains as XSL. One XSL is 100,000,000 grains.
 * Returns an em dash for missing or invalid values.
 */
export function formatXsl(grains, options = {}) {
  const { unit = true, trim = true } = options;
  const value = asBigInt(grains);
  if (value === null) return '—';
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / GRAINS_PER_XSL;
  const frac = abs % GRAINS_PER_XSL;
  let out = groupDigits(whole);
  if (frac !== 0n) {
    let digits = frac.toString().padStart(8, '0');
    if (trim) digits = digits.replace(/0+$/, '');
    out += `.${digits}`;
  }
  if (negative) out = `-${out}`;
  return unit ? `${out} XSL` : out;
}

/** Format a raw grain amount. */
export function formatGrains(grains, options = {}) {
  const { unit = true } = options;
  const value = asBigInt(grains);
  if (value === null) return '—';
  const formatted = groupDigits(value);
  return unit ? `${formatted} grains` : formatted;
}

/** Format an XSL fee rate expressed in grains per byte. */
export function formatFeeRate(grainsPerByte, options = {}) {
  const { unit = 'gr/B', digits } = options;
  const rate = Number(grainsPerByte);
  if (!Number.isFinite(rate)) return '—';
  let places = digits;
  if (places === undefined) {
    if (rate < 10) places = 2;
    else if (rate < 100) places = 1;
    else places = 0;
  }
  return `${rate.toFixed(places)} ${unit}`;
}

/** Format bytes with decimal units (the Scruple block cap is decimal 1 MB). */
export function formatBytes(bytes, options = {}) {
  const { unit = true } = options;
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '—';
  let out;
  if (n < 1_000) out = `${n.toFixed(0)} B`;
  else if (n < 1_000_000) out = `${(n / 1_000).toFixed(n < 10_000 ? 1 : 0)} kB`;
  else if (n < 1_000_000_000) out = `${(n / 1_000_000).toFixed(2)} MB`;
  else out = `${(n / 1_000_000_000).toFixed(2)} GB`;
  return unit ? out : out.replace(/ [A-Za-z]+$/, '');
}

/** Format bytes as a block size in MB, retaining enough precision for small blocks. */
export function formatMb(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '—';
  const mb = n / 1_000_000;
  if (mb === 0) return '0 MB';
  const places = mb >= 1 ? 3 : mb >= 0.001 ? 4 : 6;
  const formatted = mb
    .toFixed(places)
    .replace(/0+$/, '')
    .replace(/\.$/, '');
  return `${formatted} MB`;
}

/** Format a plain count with grouping. */
export function formatCount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return groupDigits(Math.trunc(n));
}

/** Compact human-readable number, e.g. 1,048,576 -> "1.05 M". */
export function formatCompact(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const units = [
    { threshold: 1e12, suffix: 'T' },
    { threshold: 1e9, suffix: 'G' },
    { threshold: 1e6, suffix: 'M' },
    { threshold: 1e3, suffix: 'k' }
  ];
  for (const unit of units) {
    if (abs >= unit.threshold) {
      const scaled = n / unit.threshold;
      const places = Math.abs(scaled) < 10 ? 2 : Math.abs(scaled) < 100 ? 1 : 0;
      return `${scaled.toFixed(places)} ${unit.suffix}`;
    }
  }
  if (abs >= 100) return n.toFixed(0);
  if (abs >= 1) return n.toFixed(2).replace(/\.?0+$/, '');
  return n.toFixed(2);
}

/** Format a hash rate in H/s with SI prefixes. */
export function formatHashrate(hashrate) {
  const n = Number(hashrate);
  if (!Number.isFinite(n) || n < 0) return '—';
  const units = ['', 'k', 'M', 'G', 'T', 'P', 'E', 'Z', 'Y'];
  if (n < 1_000) return `${n.toFixed(n < 10 ? 2 : 0)} H/s`;
  let value = n;
  let index = 0;
  while (value >= 1_000 && index < units.length - 1) {
    value /= 1_000;
    index += 1;
  }
  return `${value.toFixed(2)} ${units[index]}H/s`;
}

/** Format a work value (expected hashes) compactly. */
export function formatWork(work) {
  if (work === null || work === undefined) return '—';
  try {
    return formatCompact(Number(work));
  } catch {
    return '—';
  }
}

/** Format a duration in seconds as a short human-readable span. */
export function formatDuration(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1) return '<1s';
  const total = Math.round(n);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const secs = total % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (secs && parts.length < 2) parts.push(`${secs}s`);
  return parts.join(' ') || '0s';
}

/** Relative age for a Unix timestamp in seconds. */
export function formatAge(timestamp, nowMs = Date.now()) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || ts <= 0) return '—';
  const diff = nowMs / 1000 - ts;
  if (diff < 0) return `in ${formatDuration(-diff)}`;
  if (diff < 5) return 'just now';
  return `${formatDuration(diff)} ago`;
}

/** Absolute UTC timestamp, stable across server/client hydration. */
export function formatDateTime(timestamp, options = {}) {
  const { dateOnly = false } = options;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || ts <= 0) return '—';
  const date = new Date(ts * 1000);
  const iso = date.toISOString();
  const day = iso.slice(0, 10);
  if (dateOnly) return day;
  return `${day} ${iso.slice(11, 19)} UTC`;
}

/** Shorten a hash while preserving both ends. */
export function shortHash(hash, head = 8, tail = 8) {
  const s = String(hash ?? '');
  if (!s) return '—';
  if (s.length <= head + tail + 1) return s;
  return `${s.slice(0, head)}…${s.slice(-tail)}`;
}

/** Shorten a Scruple address while keeping its version prefix. */
export function shortAddress(address, head = 10, tail = 8) {
  const s = String(address ?? '');
  const parsed = parseAddress(s);
  if (!parsed) return shortHash(s, head, tail);
  return `${parsed.prefix}:${shortHash(parsed.hash, head, tail)}`;
}

/** True when the string is exactly 64 hex characters. */
export function isHex64(value) {
  return typeof value === 'string' && /^[0-9a-fA-F]{64}$/.test(value);
}

/** Parse a Scruple address into its version, prefix, hash, and canonical form. */
export function parseAddress(address) {
  if (typeof address !== 'string') return null;
  const match = address.trim().match(/^(xsl1|xsl2):([0-9a-fA-F]{64})$/);
  if (!match) return null;
  const prefix = match[1].toLowerCase();
  const hash = match[2].toLowerCase();
  return {
    prefix,
    version: prefix === 'xsl1' ? 1 : 2,
    hash,
    address: `${prefix}:${hash}`
  };
}

/** Parse a compact target (nBits) into exponent and mantissa. */
export function parseBits(bits) {
  let numeric;
  if (typeof bits === 'string') {
    const s = bits.trim();
    numeric = /^0x/i.test(s) ? Number.parseInt(s.slice(2), 16) : Number(s);
  } else {
    numeric = Number(bits);
  }
  if (!Number.isFinite(numeric)) return null;
  const value = numeric >>> 0;
  const exp = (value >>> 24) & 0xff;
  const mant = value & 0x00ff_ffff;
  return { bits: value, exp, mant };
}

/**
 * Expand a compact target into a 256-bit bigint, following SPEC.md §5.1.
 * Returns null for an invalid compact encoding.
 */
export function bitsToTarget(bits) {
  const parsed = parseBits(bits);
  if (!parsed) return null;
  const { exp, mant } = parsed;
  if (exp < 1 || exp > 32 || mant === 0) return null;
  const m = BigInt(mant);
  // The three mantissa bytes sit at buffer indices 32-exp .. 32-exp+2, so the
  // least-significant mantissa byte has weight 256^(exp-3).
  if (exp >= 3) return m << BigInt(8 * (exp - 3));
  return m >> BigInt(8 * (3 - exp));
}

/** Expected hashes for a compact target, per SPEC.md §5.1. */
export function workFromBits(bits) {
  const target = bitsToTarget(bits);
  if (target === null) return null;
  if (target >= U256_MAX) return 1n;
  return (U256_MAX - target) / (target + 1n) + 1n;
}

/** Parse a 32-byte big-endian work hex string. */
export function workFromHex(hex) {
  if (typeof hex !== 'string' || !/^[0-9a-fA-F]{64}$/.test(hex)) return null;
  return BigInt(`0x${hex}`);
}

/** Serialize a work bigint to 64 hex characters. */
export function workToHex(work) {
  if (work === null || work === undefined) return null;
  try {
    return BigInt(work).toString(16).padStart(64, '0');
  } catch {
    return null;
  }
}

/** Convert a byte array or hex string to lowercase hex. */
export function hexFromBytes(value) {
  if (typeof value === 'string') {
    if (/^[0-9a-fA-F]+$/.test(value) && value.length % 2 === 0) {
      return value.toLowerCase();
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((b) => Number(b).toString(16).padStart(2, '0')).join('');
  }
  if (value instanceof Uint8Array) {
    return Array.from(value, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return '';
}

/** Percentile helper used for local mempool fee estimates. */
export function percentile(sortedValues, q) {
  if (!Array.isArray(sortedValues) || sortedValues.length === 0) return null;
  const clamped = Math.min(1, Math.max(0, q));
  const index = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.round(clamped * (sortedValues.length - 1)))
  );
  return sortedValues[index];
}

/**
 * Derive fee-rate guidance from the local mempool. This is a heuristic, not a
 * node fee estimator: it simply summarises what this node currently holds.
 */
export function feeStats(transactions) {
  const rates = (transactions ?? [])
    .map((tx) => Number(tx.fee_per_byte))
    .filter((n) => Number.isFinite(n) && n >= 0)
    .sort((a, b) => a - b);
  if (rates.length === 0) {
    return {
      count: 0,
      empty: true,
      low: 1,
      medium: 1,
      high: 1,
      p25: 1,
      p50: 1,
      p75: 1,
      max: 1
    };
  }
  return {
    count: rates.length,
    empty: false,
    low: percentile(rates, 0.1),
    medium: percentile(rates, 0.5),
    high: percentile(rates, 0.9),
    p25: percentile(rates, 0.25),
    p50: percentile(rates, 0.5),
    p75: percentile(rates, 0.75),
    max: rates[rates.length - 1]
  };
}

/**
 * Bucket mempool transactions by fee rate for a histogram.
 * Buckets are expressed in grains per byte.
 */
export function feeHistogram(transactions) {
  const edges = [
    { label: '< 1', min: 0, max: 1 },
    { label: '1–2', min: 1, max: 2 },
    { label: '2–5', min: 2, max: 5 },
    { label: '5–10', min: 5, max: 10 },
    { label: '10–20', min: 10, max: 20 },
    { label: '20–50', min: 20, max: 50 },
    { label: '50–100', min: 50, max: 100 },
    { label: '100–200', min: 100, max: 200 },
    { label: '≥ 200', min: 200, max: Infinity }
  ];
  const buckets = edges.map((edge) => ({ ...edge, count: 0, bytes: 0 }));
  for (const tx of transactions ?? []) {
    const rate = Number(tx.fee_per_byte);
    if (!Number.isFinite(rate)) continue;
    const bucket = buckets.find(
      (b) => rate >= b.min && (rate < b.max || (b.max === Infinity && rate >= b.min))
    );
    if (!bucket) continue;
    bucket.count += 1;
    bucket.bytes += Number(tx.bytes) || 0;
  }
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  return { buckets, maxCount };
}

/** Aggregate mempool totals. */
export function mempoolStats(mempool) {
  const txs = mempool?.txs ?? [];
  const bytes = Number(mempool?.bytes) || txs.reduce((sum, tx) => sum + (Number(tx.bytes) || 0), 0);
  const totalFees = txs.reduce((sum, tx) => sum + (Number(tx.fee) || 0), 0);
  return {
    count: Number(mempool?.count) || txs.length,
    bytes,
    totalFees,
    fees: feeStats(txs),
    histogram: feeHistogram(txs)
  };
}

/**
 * Derive network hashrate, average block time, and latest difficulty from a
 * contiguous header window. Work is summed over blocks after the first header
 * and divided by the elapsed timestamp span.
 */
export function networkStats(headers) {
  const sorted = (headers ?? [])
    .filter((h) => h && Number.isFinite(Number(h.timestamp)))
    .slice()
    .sort((a, b) => Number(a.height) - Number(b.height));
  if (sorted.length === 0) {
    return {
      blocksAnalyzed: 0,
      span: null,
      avgBlockTime: null,
      hashrate: null,
      latestWork: null,
      latestTargetBits: null
    };
  }
  const latest = sorted[sorted.length - 1];
  const latestWork = latest.work
    ? workFromHex(latest.work)
    : workFromBits(latest.target_bits);
  if (sorted.length < 2) {
    return {
      blocksAnalyzed: sorted.length,
      span: null,
      avgBlockTime: null,
      hashrate: null,
      latestWork,
      latestTargetBits: latest.target_bits ?? null
    };
  }
  const first = sorted[0];
  const span = Number(latest.timestamp) - Number(first.timestamp);
  let workSum = 0n;
  for (let i = 1; i < sorted.length; i += 1) {
    const header = sorted[i];
    const work = header.work ? workFromHex(header.work) : workFromBits(header.target_bits);
    if (work !== null) workSum += work;
  }
  const avgBlockTime = span > 0 ? span / (sorted.length - 1) : null;
  const hashrate = span > 0 ? Number(workSum) / span : null;
  return {
    blocksAnalyzed: sorted.length,
    span,
    avgBlockTime,
    hashrate,
    latestWork,
    latestTargetBits: latest.target_bits ?? null
  };
}

/** Circulating supply after the genesis burn, in grains. */
export function circulatingSupplyGrains(height) {
  const h = Number(height);
  if (!Number.isFinite(h) || h < 0) return null;
  return BigInt(Math.trunc(h)) * BLOCK_REWARD_GRAINS;
}

/** Total emitted subsidy including the unspendable genesis output, in grains. */
export function emittedSupplyGrains(height) {
  const h = Number(height);
  if (!Number.isFinite(h) || h < 0) return null;
  return (BigInt(Math.trunc(h)) + 1n) * BLOCK_REWARD_GRAINS;
}

/** True when a mempool/transaction fee rate meets the relay floor. */
export function meetsRelayFloor(feePerByte) {
  return Number(feePerByte) >= 1;
}

/**
 * Fee-rate colour ramp modelled on mempool.space: dark green (cheap) through
 * yellow and orange to deep magenta (expensive). Used for block cubes and fee
 * rate chips. Scruple fee rates are in grains per byte, which sit on the same
 * 1..300 numeric range as mempool.space sat/vB values.
 */
export const MEMPOOL_FEE_COLORS = [
  '007d3d',
  '557d00',
  '5d7d01',
  '637d02',
  '6d7d04',
  '757d05',
  '7d7d06',
  '867d08',
  '8c7d09',
  '957d0b',
  '9b7d0c',
  'a67d0e',
  'aa7d0f',
  'b27d10',
  'bb7d11',
  'bf7d12',
  'bf7815',
  'bf7319',
  'be6c1e',
  'be6820',
  'bd6125',
  'bd5c28',
  'bc552d',
  'bc4f30',
  'bc4a34',
  'bb4339',
  'bb3d3c',
  'bb373f',
  'ba3243',
  'b92b48',
  'b9254b',
  'b8214d',
  'b71d4f',
  'b61951',
  'b41453',
  'b30e55',
  'b10857',
  'b00259',
  'ae005b'
];

const FEE_SCALE_MAX = 300;

/** Return a hex background colour for a fee rate. */
export function feeColor(feePerByte) {
  const n = Number(feePerByte);
  if (!Number.isFinite(n) || n <= 0) return '#4a5266';
  const clamped = Math.min(FEE_SCALE_MAX, Math.max(1, n));
  const index = Math.min(
    MEMPOOL_FEE_COLORS.length - 1,
    Math.floor(((clamped - 1) / (FEE_SCALE_MAX - 1)) * MEMPOOL_FEE_COLORS.length)
  );
  return `#${MEMPOOL_FEE_COLORS[index]}`;
}

/** Return a bright text colour for a fee rate, matching mempool.space cues. */
export function feeTextColor(feePerByte) {
  const n = Number(feePerByte);
  if (!Number.isFinite(n) || n <= 0) return 'var(--dim)';
  if (n < 10) return 'var(--green)';
  if (n < 50) return 'var(--yellow)';
  return 'var(--red)';
}

/** Lighten or darken a hex colour by a multiplicative factor. */
export function shadeHex(hex, factor) {
  const s = String(hex ?? '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return hex;
  const f = Number(factor);
  const safe = Number.isFinite(f) ? f : 1;
  const channels = [0, 2, 4].map((offset) => {
    const value = Number.parseInt(s.slice(offset, offset + 2), 16);
    return Math.max(0, Math.min(255, Math.round(value * safe)));
  });
  return `#${channels.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** Format a fee rate as a bare number for compact cube labels. */
export function formatFeeNumber(feePerByte, digits = 0) {
  const n = Number(feePerByte);
  if (!Number.isFinite(n)) return '—';
  const places = n < 10 ? 2 : n < 100 ? 1 : digits;
  return n.toFixed(places).replace(/\.?0+$/, '');
}
