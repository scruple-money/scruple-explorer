import {
  bitsToTarget,
  circulatingSupplyGrains,
  emittedSupplyGrains,
  feeHistogram,
  feeStats,
  formatAge,
  formatBytes,
  formatCompact,
  formatDuration,
  formatFeeRate,
  formatGrains,
  formatHashrate,
  formatMb,
  formatWork,
  formatXsl,
  groupDigits,
  hexFromBytes,
  isHex64,
  meetsRelayFloor,
  networkStats,
  parseAddress,
  shortHash,
  workFromBits,
  workFromHex,
  workToHex
} from '../src/lib/format.js';

let checks = 0;

function eq(actual, expected, label) {
  checks += 1;
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function ok(condition, label) {
  checks += 1;
  if (!condition) throw new Error(`${label}: assertion failed`);
}

const hash = 'a'.repeat(64);
const addr1 = `xsl1:${'1'.repeat(64)}`;
const addr2 = `xsl2:${'2'.repeat(64)}`;

// Units and amounts
eq(formatXsl(100_000_000n), '1 XSL', 'formatXsl whole');
eq(formatXsl(40_000_000), '0.4 XSL', 'formatXsl fraction');
eq(formatXsl(1), '0.00000001 XSL', 'formatXsl one grain');
eq(formatXsl(100_000_001), '1.00000001 XSL', 'formatXsl mixed');
eq(formatXsl(0), '0 XSL', 'formatXsl zero');
eq(formatXsl(null), '—', 'formatXsl null');
eq(formatGrains(100_000_000), '100,000,000 grains', 'formatGrains');
eq(groupDigits(1_234_567), '1,234,567', 'groupDigits');
eq(formatFeeRate(1), '1.00 gr/B', 'formatFeeRate low');
eq(formatFeeRate(293.255), '293 gr/B', 'formatFeeRate high');
eq(formatBytes(126), '126 B', 'formatBytes small');
eq(formatBytes(1_000_000), '1.00 MB', 'formatBytes MB');
eq(formatMb(126), '0.000126 MB', 'formatMb small');
eq(formatMb(467), '0.000467 MB', 'formatMb 467');
eq(formatMb(1_000_000), '1 MB', 'formatMb 1MB');
eq(formatMb(0), '0 MB', 'formatMb zero');
eq(formatDuration(300), '5m', 'formatDuration 5m');
eq(formatDuration(90), '1m 30s', 'formatDuration 90s');
eq(formatDuration(3661), '1h 1m', 'formatDuration 1h');
eq(formatDuration(86_400), '1d', 'formatDuration 1d');
eq(formatAge(1000, 1_120_000), '2m ago', 'formatAge past');
eq(formatAge(1000, 940_000), 'in 1m', 'formatAge future');
eq(shortHash(hash), 'aaaaaaaa…aaaaaaaa', 'shortHash');
eq(formatCompact(1_048_576), '1.05 M', 'formatCompact');
eq(formatHashrate(3500), '3.50 kH/s', 'formatHashrate');
eq(formatWork(16n), '16', 'formatWork');
eq(formatWork(null), '—', 'formatWork null');
eq(hexFromBytes([1, 2, 255]), '0102ff', 'hexFromBytes');

// Address parsing
ok(isHex64(hash), 'isHex64 valid');
ok(!isHex64('abc'), 'isHex64 invalid');
eq(parseAddress(addr1)?.version, 1, 'parseAddress xsl1');
eq(parseAddress(addr2)?.version, 2, 'parseAddress xsl2');
eq(parseAddress(addr1)?.hash, '1'.repeat(64), 'parseAddress hash');
ok(parseAddress('xsl1:abc') === null, 'parseAddress short rejected');
ok(parseAddress('btc1:' + hash) === null, 'parseAddress wrong prefix rejected');

// Compact target expansion and work
eq(bitsToTarget('0x200fffff'), 0x0fffffn << 232n, 'bitsToTarget devnet');
eq(bitsToTarget('0x1f0fffff'), 0x0fffffn << 224n, 'bitsToTarget testnet');
eq(bitsToTarget('0x1e0fffff'), 0x0fffffn << 216n, 'bitsToTarget mainnet');
eq(workFromBits('0x200fffff'), 16n, 'workFromBits devnet');
eq(workFromBits('0x1f0fffff'), 4096n, 'workFromBits testnet');
eq(workFromBits('0x1e0fffff'), 1_048_577n, 'workFromBits mainnet');
const workHex = workToHex(16n);
eq(workHex.length, 64, 'workToHex length');
ok(workHex.endsWith('10'), 'workToHex value');
eq(workFromHex(workHex), 16n, 'workFromHex roundtrip');
ok(workFromBits('0x00000000') === null, 'workFromBits zero mantissa rejected');
ok(bitsToTarget('0x210fffff') === null, 'bitsToTarget bad exponent rejected');

// Fee statistics and histogram
const emptyFees = feeStats([]);
ok(emptyFees.empty, 'feeStats empty flag');
eq(emptyFees.low, 1, 'feeStats empty low');
const fees = feeStats([{ fee_per_byte: 1 }, { fee_per_byte: 2 }, { fee_per_byte: 3 }]);
eq(fees.low, 1, 'feeStats low');
eq(fees.medium, 2, 'feeStats medium');
eq(fees.high, 3, 'feeStats high');
const histogram = feeHistogram([
  { fee_per_byte: 0.5, bytes: 100 },
  { fee_per_byte: 1, bytes: 100 },
  { fee_per_byte: 2, bytes: 100 },
  { fee_per_byte: 3, bytes: 100 },
  { fee_per_byte: 5, bytes: 100 },
  { fee_per_byte: 10, bytes: 100 },
  { fee_per_byte: 100, bytes: 100 },
  { fee_per_byte: 200, bytes: 100 },
  { fee_per_byte: 500, bytes: 100 }
]);
const bucketCount = (label) => histogram.buckets.find((bucket) => bucket.label === label)?.count;
eq(bucketCount('< 1'), 1, 'histogram <1');
eq(bucketCount('1–2'), 1, 'histogram 1-2');
eq(bucketCount('2–5'), 2, 'histogram 2-5');
eq(bucketCount('5–10'), 1, 'histogram 5-10');
eq(bucketCount('10–20'), 1, 'histogram 10-20');
eq(bucketCount('100–200'), 1, 'histogram 100-200');
eq(bucketCount('≥ 200'), 2, 'histogram >=200');
eq(meetsRelayFloor(1), true, 'relay floor met');
eq(meetsRelayFloor(0.5), false, 'relay floor unmet');

// Network stats
const stats = networkStats([
  { height: 1, timestamp: 1000, target_bits: '0x200fffff' },
  { height: 2, timestamp: 1300, target_bits: '0x200fffff' },
  { height: 3, timestamp: 1600, target_bits: '0x200fffff' }
]);
eq(stats.blocksAnalyzed, 3, 'networkStats blocks');
eq(stats.span, 600, 'networkStats span');
eq(stats.avgBlockTime, 300, 'networkStats average');
eq(stats.latestWork, 16n, 'networkStats latest work');
ok(Math.abs(stats.hashrate - 32 / 600) < 1e-12, 'networkStats hashrate');

// Supply
eq(circulatingSupplyGrains(6), 600_000_000n, 'circulating supply');
eq(emittedSupplyGrains(6), 700_000_000n, 'emitted supply');

console.log(`unit verification passed (${checks} assertions)`);
