import {
  addressesEqual,
  bitsToTarget,
  circulatingSupplyGrains,
  emittedSupplyGrains,
  feeHistogram,
  feeStats,
  formatAddressBech32m,
  formatAddressLegacy,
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
  networkAddressHrp,
  networkStats,
  normalizeNetwork,
  parseAddress,
  parseAddressDetailed,
  shortAddress,
  shortHash,
  workFromBits,
  workFromHex,
  workToHex
} from '../src/lib/format.js';
import {
  buildChainSeries,
  buildMiningAnalytics,
  buildNodeHistorySeries,
  buildRichList,
  chooseBucketSeconds,
  classifyPoolPayoutTx,
  countryFlag,
  formatChartTime,
  formatTps,
  isPrivateOrReservedIp,
  normalizeRange,
  parsePeerAddr,
  summarizeNodes
} from '../src/lib/analytics.js';
import {
  classifyAddressHistoryDirection,
  normalizeAddressHistoryEntry,
  summarizeAddressActivity
} from '../src/lib/address.js';
import { buildQrSvgData, buildQrSvgMarkup } from '../src/lib/qr.js';
import { encode as encodeRawQr } from 'uqr';
import {
  computeGrowthState,
  ECOSYSTEM_APPS,
  ECOSYSTEM_HARDWARE,
  ECOSYSTEM_SIDECHAINS,
  ECOSYSTEM_WALLETS,
  FALLBACK_MINT,
  LIVE_TIMELINE_PROGRESS
} from '../src/lib/ecosystem/catalog.js';
import { blake3DomainHex, blake3Hex, bytesToHex } from '../src/lib/blake3.js';
import {
  computeSighashHex,
  decodeTransactionHex,
  deriveV1AddrHash,
  deriveV2AddrHash,
  encodeVarint,
  extractTxHexFromBlockHex,
  PK_LEN,
  SIG_LEN
} from '../src/lib/tx-decode.js';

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

// Address parsing (legacy + BIP-350 Bech32m)
ok(isHex64(hash), 'isHex64 valid');
ok(!isHex64('abc'), 'isHex64 invalid');
eq(parseAddress(addr1)?.version, 1, 'parseAddress xsl1');
eq(parseAddress(addr1)?.format, 'legacy', 'parseAddress xsl1 format');
eq(parseAddress(addr2)?.version, 2, 'parseAddress xsl2');
eq(parseAddress(addr1)?.hash, '1'.repeat(64), 'parseAddress hash');
eq(shortAddress(addr1, 6, 4), 'xsl1:111111…1111', 'shortAddress legacy');
ok(parseAddress('xsl1:abc') === null, 'parseAddress short rejected');
ok(parseAddress('btc1:' + hash) === null, 'parseAddress wrong prefix rejected');

eq(normalizeNetwork('Mainnet'), 'mainnet', 'normalizeNetwork mainnet');
eq(networkAddressHrp('testnet'), 'txsl', 'networkAddressHrp testnet');
eq(networkAddressHrp('unknown'), null, 'networkAddressHrp unknown');
eq(formatAddressLegacy(1, '3A'.repeat(32)), `xsl1:${'3a'.repeat(32)}`, 'formatAddressLegacy');

const b32Hash = '3a'.repeat(32);
const expectedBech32m = [
  ['mainnet', 1, 'xsl1p8gar5w368gar5w368gar5w368gar5w368gar5w368gar5w368gaqtkf0pn'],
  ['mainnet', 2, 'xsl1z8gar5w368gar5w368gar5w368gar5w368gar5w368gar5w368gaqrtsq0c'],
  ['testnet', 1, 'txsl1p8gar5w368gar5w368gar5w368gar5w368gar5w368gar5w368gaqqed37x'],
  ['testnet', 2, 'txsl1z8gar5w368gar5w368gar5w368gar5w368gar5w368gar5w368gaqgy57sd'],
  ['devnet', 1, 'dxsl1p8gar5w368gar5w368gar5w368gar5w368gar5w368gar5w368gaq95crxg'],
  ['devnet', 2, 'dxsl1z8gar5w368gar5w368gar5w368gar5w368gar5w368gar5w368gaqdfpvgr']
];
for (const [net, ver, expected] of expectedBech32m) {
  const encoded = formatAddressBech32m(net, ver, b32Hash);
  eq(encoded, expected, `formatAddressBech32m ${net} v${ver}`);
  const parsed = parseAddress(encoded);
  eq(parsed?.format, 'bech32m', `parseAddress bech32m format ${net} v${ver}`);
  eq(parsed?.network, net, `parseAddress bech32m network ${net} v${ver}`);
  eq(parsed?.version, ver, `parseAddress bech32m version ${net} v${ver}`);
  eq(parsed?.hash, b32Hash, `parseAddress bech32m hash ${net} v${ver}`);
  eq(parsed?.address, expected, `parseAddress bech32m canonical ${net} v${ver}`);
  eq(parsed?.legacy, `xsl${ver}:${b32Hash}`, `parseAddress bech32m legacy ${net} v${ver}`);

  // All-uppercase Bech32m is valid per BIP-350 and canonicalizes to lowercase.
  const upper = parseAddress(encoded.toUpperCase());
  eq(upper?.address, expected, `parseAddress bech32m uppercase ${net} v${ver}`);
  eq(upper?.hash, b32Hash, `parseAddress bech32m uppercase hash ${net} v${ver}`);

  // Mixed case must be rejected.
  const mixed = encoded[0].toUpperCase() + encoded.slice(1);
  const mixedRes = parseAddressDetailed(mixed);
  ok(!mixedRes.ok && mixedRes.isAddressLike, `parseAddress rejects mixed case ${net} v${ver}`);

  // Single-character typo must be rejected by checksum.
  const idx = encoded.length - 3;
  const typo = encoded.slice(0, idx) + (encoded[idx] === 'q' ? 'p' : 'q') + encoded.slice(idx + 1);
  const typoRes = parseAddressDetailed(typo);
  ok(!typoRes.ok && typoRes.isAddressLike, `parseAddress rejects typo ${net} v${ver}`);
  ok(/checksum/i.test(typoRes.error), `typo error mentions checksum ${net} v${ver}`);
}

const mainnetV1 = expectedBech32m[0][2];
const mainnetV2 = expectedBech32m[1][2];
eq(shortAddress(mainnetV1, 10, 8), 'xsl1p8gar5…aqtkf0pn', 'shortAddress bech32m');
ok(addressesEqual(mainnetV1, `xsl1:${b32Hash}`), 'addressesEqual bech32m vs legacy');
ok(!addressesEqual(mainnetV1, mainnetV2), 'addressesEqual rejects different version');
ok(!addressesEqual(mainnetV1, addr1), 'addressesEqual rejects different hash');
ok(parseAddress('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4') === null, 'parseAddress rejects btc bech32');
ok(parseAddressDetailed('xsl1p8gar5w361invalid').isAddressLike, 'typo digit 1 flagged as address-like');
ok(!parseAddressDetailed('zz-no-such-identifier-424242').isAddressLike, 'random query not address-like');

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

// Analytics helpers
eq(normalizeRange('24H'), '24h', 'normalizeRange 24H');
eq(normalizeRange('bogus'), 'all', 'normalizeRange fallback');
eq(chooseBucketSeconds(3_600), 300, 'chooseBucketSeconds 1h');
eq(chooseBucketSeconds(30 * 86_400), 43_200, 'chooseBucketSeconds 30d');
eq(formatTps(0), '0 tx/s', 'formatTps zero');
eq(formatTps(0.005), '0.0050 tx/s', 'formatTps millitps');
eq(formatTps(2.5), '2.50 tx/s', 'formatTps standard');
eq(formatChartTime(1_796_421_600, 3_600), '22:00', 'formatChartTime short');
eq(countryFlag('us'), '🇺🇸', 'countryFlag US');

// Peer address & IP classification
const parsedV4 = parsePeerAddr('18.216.208.29:18333');
eq(parsedV4?.host, '18.216.208.29', 'parsePeerAddr v4 host');
eq(parsedV4?.port, 18333, 'parsePeerAddr v4 port');
eq(parsedV4?.key, '18.216.208.29:18333', 'parsePeerAddr v4 key');
const parsedV6 = parsePeerAddr('[::ffff:18.216.208.29]:18333');
eq(parsedV6?.key, '18.216.208.29:18333', 'parsePeerAddr mapped v6 unwrapped');
eq(parsePeerAddr('not-an-addr'), null, 'parsePeerAddr invalid');
eq(isPrivateOrReservedIp('192.168.0.101'), true, 'RFC1918 192.168 private');
eq(isPrivateOrReservedIp('10.0.0.5'), true, 'RFC1918 10/8 private');
eq(isPrivateOrReservedIp('127.0.0.1'), true, 'loopback private');
eq(isPrivateOrReservedIp('18.216.208.29'), false, 'public IPv4 not private');

// Chain time-series aggregation
const sampleBlocks = [
  { height: 0, timestamp: 1_000, target_bits: '0x200fffff', tx_count: 1, bytes: 150, decoded: true },
  {
    height: 1,
    timestamp: 10_000,
    target_bits: '0x200fffff',
    tx_count: 3,
    bytes: 1_200,
    decoded: true,
    non_coinbase_txs: 2,
    non_coinbase_bytes: 1_000,
    total_fees: 5_000,
    avg_fee_rate: 5,
    median_fee_rate: 5,
    max_fee_rate: 6
  },
  {
    height: 2,
    timestamp: 10_300,
    target_bits: '0x200fffff',
    tx_count: 1,
    bytes: 200,
    decoded: true,
    non_coinbase_txs: 0,
    non_coinbase_bytes: 0,
    total_fees: 0,
    avg_fee_rate: 0,
    median_fee_rate: 0,
    max_fee_rate: 0
  },
  {
    height: 3,
    timestamp: 10_600,
    target_bits: '0x200fffff',
    tx_count: 5,
    bytes: 2_200,
    decoded: true,
    non_coinbase_txs: 4,
    non_coinbase_bytes: 2_000,
    total_fees: 20_000,
    avg_fee_rate: 10,
    median_fee_rate: 10,
    max_fee_rate: 12
  }
];
const series = buildChainSeries(sampleBlocks, 'all');
eq(series.summary.blockCount, 3, 'chain series excludes genesis when post-genesis exists');
eq(series.summary.totalTxs, 9, 'chain series total txs');
eq(series.summary.nonCoinbaseTxs, 6, 'chain series non-coinbase txs');
eq(series.summary.totalFeesGrains, 25_000, 'chain series total fees');
ok(Math.abs(series.summary.avgFeeRate - 25_000 / 3_000) < 1e-9, 'chain series weighted avg fee rate');
eq(series.summary.avgBlockTime, 300, 'chain series avg block time');
ok(series.points.length >= 2, 'chain series emitted multiple time buckets');

// Node geography summarization
const nodeSummary = summarizeNodes(
  [
    {
      addr: '18.216.208.29:18333',
      host: '18.216.208.29',
      isPrivate: false,
      reachable: true,
      connectedToLocal: true,
      height: 272,
      rttMs: 40,
      geo: {
        country: 'United States',
        countryCode: 'US',
        region: 'Ohio',
        city: 'Columbus',
        lat: 39.96,
        lon: -83.0,
        asn: 16509,
        org: 'Amazon.com, Inc.'
      }
    },
    {
      addr: '13.135.169.67:18333',
      host: '13.135.169.67',
      isPrivate: false,
      reachable: true,
      connectedToLocal: true,
      height: 272,
      rttMs: 110,
      geo: {
        country: 'United Kingdom',
        countryCode: 'GB',
        region: 'England',
        city: 'London',
        lat: 51.51,
        lon: -0.13,
        asn: 16509,
        org: 'Amazon.com, Inc.'
      }
    },
    {
      addr: '192.168.0.101:18333',
      host: '192.168.0.101',
      isPrivate: true,
      reachable: true,
      connectedToLocal: true,
      height: 270,
      rttMs: 5,
      geo: null
    }
  ],
  272
);
eq(nodeSummary.totalKnown, 3, 'node summary total');
eq(nodeSummary.reachableCount, 3, 'node summary reachable');
eq(nodeSummary.syncedCount, 3, 'node summary synced within +/-2');
eq(nodeSummary.countryCount, 2, 'node summary countries');
eq(nodeSummary.privateCount, 1, 'node summary private count');
eq(nodeSummary.clusters.length, 2, 'node summary map clusters');
eq(nodeSummary.organizations[0]?.count, 2, 'node summary grouped org');

const hist = buildNodeHistorySeries(
  [
    { ts: 1_000, reachableNodes: 3 },
    { ts: 100_000, reachableNodes: 4 }
  ],
  '24h'
);
eq(hist.length, 1, 'node history 24h filter');

// Rich list aggregation
const richHashA = 'aa'.repeat(32);
const richHashB = 'bb'.repeat(32);
const richHashC = 'cc'.repeat(32);
const rich = buildRichList(
  [
    { v: 1, h: richHashA, a: '300000000', bh: 5 },
    { v: 1, h: richHashA, a: '200000000', bh: 8 },
    { v: 2, h: richHashB, a: '400000000', bh: 9 },
    { v: 1, h: richHashC, a: '100000000', bh: 10 }
  ],
  { network: 'mainnet', tipHeight: 10, syncedHeight: 10 }
);
eq(rich.status.complete, true, 'richList complete');
eq(rich.summary.fundedAddresses, 3, 'richList funded addresses');
eq(rich.summary.singleKeyAddresses, 2, 'richList single-key count');
eq(rich.summary.multisigAddresses, 1, 'richList multisig count');
eq(rich.summary.totalUtxos, 4, 'richList total UTXOs');
eq(rich.summary.circulatingSupplyGrains, '1000000000', 'richList supply');
eq(rich.summary.medianBalanceGrains, '400000000', 'richList median balance');
eq(rich.entries.length, 3, 'richList entry count');
eq(rich.entries[0].rank, 1, 'richList rank 1');
eq(rich.entries[0].balanceGrains, '500000000', 'richList rank 1 balance');
eq(rich.entries[0].utxoCount, 2, 'richList rank 1 utxo count');
eq(rich.entries[0].supplyPct, 50, 'richList rank 1 supply pct');
eq(rich.entries[0].lastActiveHeight, 8, 'richList rank 1 last active height');
ok(rich.entries[0].address.startsWith('xsl1p'), 'richList rank 1 bech32m v1');
eq(rich.entries[1].rank, 2, 'richList rank 2');
eq(rich.entries[1].version, 2, 'richList rank 2 multisig');
ok(rich.entries[1].address.startsWith('xsl1z'), 'richList rank 2 bech32m v2');
eq(rich.entries[1].supplyPct, 40, 'richList rank 2 supply pct');
eq(rich.entries[1].cumulativePct, 90, 'richList rank 2 cumulative pct');
eq(rich.entries[2].supplyPct, 10, 'richList rank 3 supply pct');
eq(rich.summary.top10SharePct, 100, 'richList top10 share');
eq(rich.summary.multisigSharePct, 40, 'richList multisig share');

// Mining & Pool payout classification and analytics
const staticPoolHash = '59'.repeat(32);
const rotPoolA = '9f'.repeat(32);
const rotPoolB = '6d'.repeat(32);
const rotChange = '48'.repeat(32);
const soloHash = 'aa'.repeat(32);
const miner1 = '01'.repeat(32);
const miner2 = '02'.repeat(32);
const miner3 = '03'.repeat(32);
const miner4 = '04'.repeat(32);

// Static-address batched pool payout (like 71f4fdff...)
const staticPayoutClassified = classifyPoolPayoutTx(
  {
    block_height: 1145,
    is_coinbase: false,
    fee: 612,
    inputs: [
      { height: 1095, tx_index: 0, out_index: 0, addr_version: 1, addr_hash: staticPoolHash, amount: 100_000_000 },
      { height: 1117, tx_index: 0, out_index: 0, addr_version: 1, addr_hash: staticPoolHash, amount: 100_000_000 }
    ],
    outputs: [
      { index: 0, addr_version: 1, addr_hash: miner1, amount: 90_000_000 },
      { index: 1, addr_version: 1, addr_hash: miner2, amount: 60_000_000 },
      { index: 2, addr_version: 1, addr_hash: miner3, amount: 49_999_388 }
    ]
  },
  { network: 'mainnet' }
);
ok(staticPayoutClassified !== null, 'classifyPoolPayoutTx detects static batched pool payout');
eq(staticPayoutClassified.coinbaseInputCount, 2, 'static payout coinbase count');
eq(staticPayoutClassified.recipientCount, 3, 'static payout recipient count');
eq(staticPayoutClassified.minLagBlocks, 28, 'static payout min lag');
ok(/static-address/i.test(staticPayoutClassified.pattern), 'static payout pattern label');

// Rotating-address pool payout with change carry-over (like 3d6cc2bb...)
const rotPayoutClassified = classifyPoolPayoutTx(
  {
    block_height: 1150,
    is_coinbase: false,
    fee: 827,
    inputs: [
      { height: 1109, tx_index: 3, out_index: 1, addr_version: 1, addr_hash: rotChange, amount: 12_679_885 },
      { height: 1125, tx_index: 0, out_index: 0, addr_version: 1, addr_hash: rotPoolB, amount: 100_000_000 }
    ],
    outputs: [
      { index: 0, addr_version: 1, addr_hash: miner1, amount: 40_000_000 },
      { index: 1, addr_version: 1, addr_hash: miner2, amount: 30_000_000 },
      { index: 2, addr_version: 1, addr_hash: miner3, amount: 22_679_058 },
      { index: 3, addr_version: 1, addr_hash: miner4, amount: 20_000_000 }
    ]
  },
  { network: 'mainnet' }
);
ok(rotPayoutClassified !== null, 'classifyPoolPayoutTx detects rotating pool payout');
eq(rotPayoutClassified.coinbaseInputCount, 1, 'rotating payout coinbase count');
eq(rotPayoutClassified.nonCoinbaseInputCount, 1, 'rotating payout change input count');
eq(rotPayoutClassified.minLagBlocks, 25, 'rotating payout min lag');
ok(/change carry-over/i.test(rotPayoutClassified.pattern), 'rotating payout pattern label');

// Solo miner consolidation (2 coinbases -> 1 output) must NOT be classified as a pool payout
const soloConsolidation = classifyPoolPayoutTx({
  block_height: 1140,
  is_coinbase: false,
  fee: 500,
  inputs: [
    { height: 1100, tx_index: 0, out_index: 0, addr_version: 1, addr_hash: soloHash, amount: 100_000_000 },
    { height: 1105, tx_index: 0, out_index: 0, addr_version: 1, addr_hash: soloHash, amount: 100_000_000 }
  ],
  outputs: [{ index: 0, addr_version: 2, addr_hash: soloHash, amount: 199_999_500 }]
});
eq(soloConsolidation, null, 'solo consolidation not misclassified as pool payout');

// Full mining analytics clustering (static pool + rotating pool linked by change & shared recipients + solo miner)
const miningResult = buildMiningAnalytics(
  {
    coinbases: [
      { h: 1, ts: 10_000, addr: `1:${staticPoolHash}`, a: '100000000', fee: '0', outCount: 1 },
      { h: 2, ts: 10_300, addr: `1:${staticPoolHash}`, a: '100000000', fee: '0', outCount: 1 },
      { h: 3, ts: 10_600, addr: `1:${rotPoolA}`, a: '100000000', fee: '0', outCount: 1 },
      { h: 4, ts: 10_900, addr: `1:${rotPoolB}`, a: '100000000', fee: '0', outCount: 1 },
      { h: 5, ts: 11_200, addr: `1:${soloHash}`, a: '100000000', fee: '0', outCount: 1 },
      { h: 6, ts: 11_500, addr: `1:${soloHash}`, a: '100000000', fee: '0', outCount: 1 }
    ],
    spends: [
      {
        bh: 30,
        txIndex: 1,
        ts: 19_000,
        txid: '11'.repeat(32),
        cbHeights: [1],
        cbCount: 1,
        nonCbCount: 0,
        inAddrs: [`1:${staticPoolHash}`],
        outCount: 3,
        extOutCount: 3,
        totalOut: '99999000',
        fee: '1000',
        bytes: 500,
        isPoolPayout: true,
        outputs: [
          { idx: 0, v: 1, h: miner1, a: '40000000', self: false },
          { idx: 1, v: 1, h: miner2, a: '35000000', self: false },
          { idx: 2, v: 1, h: miner3, a: '24999000', self: false }
        ]
      },
      {
        bh: 31,
        txIndex: 1,
        ts: 19_300,
        txid: '22'.repeat(32),
        cbHeights: [3],
        cbCount: 1,
        nonCbCount: 0,
        inAddrs: [`1:${rotPoolA}`],
        outCount: 4,
        extOutCount: 4,
        totalOut: '99999000',
        fee: '1000',
        bytes: 550,
        isPoolPayout: true,
        outputs: [
          { idx: 0, v: 1, h: miner1, a: '30000000', self: false },
          { idx: 1, v: 1, h: rotChange, a: '10000000', self: false },
          { idx: 2, v: 1, h: miner2, a: '30000000', self: false },
          { idx: 3, v: 1, h: miner4, a: '29999000', self: false }
        ]
      },
      {
        bh: 32,
        txIndex: 1,
        ts: 19_600,
        txid: '33'.repeat(32),
        cbHeights: [4],
        cbCount: 1,
        nonCbCount: 1,
        inAddrs: [`1:${rotChange}`, `1:${rotPoolB}`],
        outCount: 3,
        extOutCount: 3,
        totalOut: '109999000',
        fee: '1000',
        bytes: 600,
        isPoolPayout: true,
        changeFromTxids: ['22'.repeat(32)],
        changeOutpoints: ['31:1:1'],
        outputs: [
          { idx: 0, v: 1, h: miner1, a: '50000000', self: false },
          { idx: 1, v: 1, h: miner2, a: '35000000', self: false },
          { idx: 2, v: 1, h: miner4, a: '24999000', self: false }
        ]
      }
    ],
    utxos: [
      { v: 1, h: staticPoolHash, a: '100000000', bh: 2, cb: 1 }, // unspent pool treasury
      { v: 1, h: soloHash, a: '100000000', bh: 5, cb: 1 }, // mature at syncedHeight 28 (28+1 >= 5+24)
      { v: 1, h: soloHash, a: '100000000', bh: 6, cb: 1 } // immature at syncedHeight 28 (28+1 < 6+24)
    ]
  },
  { network: 'mainnet', range: 'all', tipHeight: 28, syncedHeight: 28, coinbaseMaturity: 24 }
);

eq(miningResult.summary.windowBlocks, 6, 'mining total blocks');
eq(miningResult.summary.windowPoolBlocks, 4, 'mining pool blocks (includes unspent block 2 of static pool + both rotating blocks)');
eq(miningResult.summary.windowSoloBlocks, 2, 'mining solo blocks');
ok(Math.abs(miningResult.summary.poolSharePct - (4 / 6) * 100) < 0.01, 'mining pool share pct');
eq(miningResult.summary.totalPools, 2, 'mining clustered into 2 distinct pools (static + rotating)');
eq(miningResult.summary.totalSolo, 1, 'mining 1 solo miner');
eq(miningResult.summary.poolTreasuryGrains, '100000000', 'mining pool treasury');
eq(miningResult.summary.soloTreasuryGrains, '200000000', 'mining solo treasury');
eq(miningResult.summary.soloMatureGrains, '100000000', 'mining solo mature treasury');
eq(miningResult.summary.soloImmatureGrains, '100000000', 'mining solo immature treasury');
eq(miningResult.summary.totalPoolPayouts, 3, 'mining 3 pool payouts detected');
// Check that output 1 (rotChange) of tx 22..22 was retroactively tagged as pool change!
const tx22 = miningResult.payouts.find((p) => p.txid === '22'.repeat(32));
ok(Boolean(tx22), 'mining payout tx22 present');
eq(tx22.changeOutputs, 1, 'mining payout tx22 detected 1 pool change output');
eq(tx22.minersPaid, 3, 'mining payout tx22 counted 3 actual miners paid');

// Address history direction & confirmed/pending balance summary
{
  const targetHash = 'bc85d0ac50dd488dd50ee009b523d3a1b34aefd3d20aa0f82bc108bb5aa44289';
  const extHash = '4a6eeee764aea0074a8cbbef6b27c6a891f51c763a48993cf704419bd6ca1b09';
  const pendingTxid = '8739950b1844a9c2f75930c45e513521d3aafce1ceb2001ba192735010fdbe68';
  const tx1286 = '9a640a36884aa25e8ab5cf2ac2e1d6a9fc7afa01342c9da386d952d34f88a2b4';
  const tx1282 = '69c91ab945887ce18b427b6569e6bb98cce7f7c1bd338ea215e8ad17982dcdda';

  // Exact regression case: multi-address consolidation in mempool where the node
  // returned direction="sent" despite net +7.99015391 XSL to this address.
  const pendingSummary = summarizeAddressActivity({
    utxos: [
      {
        outpoint: { height: 1286, tx_index: 1, out_index: 0 },
        txid: tx1286,
        amount: 100_000_000,
        addr_version: 1,
        addr_hash: targetHash,
        coinbase: false,
        mature: true
      },
      {
        outpoint: { height: 1282, tx_index: 1, out_index: 0 },
        txid: tx1282,
        amount: 100_984_609,
        addr_version: 1,
        addr_hash: targetHash,
        coinbase: false,
        mature: true
      }
    ],
    history: [
      {
        txid: pendingTxid,
        direction: 'sent',
        amount: 799_015_391,
        fee: 2986,
        block_height: null,
        timestamp: null,
        confirmations: 0,
        coinbase: false,
        wallet_inputs: [
          { addr_hash: targetHash, amount: 100_984_609, outpoint: { height: 1282, tx_index: 1, out_index: 0 } },
          { addr_hash: targetHash, amount: 100_000_000, outpoint: { height: 1286, tx_index: 1, out_index: 0 } }
        ],
        wallet_outputs: [{ addr_hash: targetHash, amount: 1_000_000_000, out_index: 1 }],
        external_outputs: [{ addr_hash: extHash, amount: 63_977_914, out_index: 0 }],
        raw_hex: 'deadbeef'
      },
      {
        txid: tx1286,
        direction: 'received',
        amount: 100_000_000,
        fee: 763,
        block_height: 1286,
        timestamp: 1796778810,
        confirmations: 15,
        coinbase: false,
        wallet_inputs: [],
        wallet_outputs: [{ addr_hash: targetHash, amount: 100_000_000, out_index: 0 }],
        external_outputs: []
      },
      {
        txid: tx1282,
        direction: 'received',
        amount: 100_984_609,
        fee: 1138,
        block_height: 1282,
        timestamp: 1796777711,
        confirmations: 19,
        coinbase: false,
        wallet_inputs: [],
        wallet_outputs: [{ addr_hash: targetHash, amount: 100_984_609, out_index: 0 }],
        external_outputs: []
      }
    ]
  });

  eq(pendingSummary.balance, '200984609', 'pending case confirmed mature balance');
  eq(pendingSummary.totalBalance, '200984609', 'pending case confirmed totalBalance');
  eq(pendingSummary.received, '200984609', 'pending case confirmed received excludes mempool');
  eq(pendingSummary.sent, '0', 'pending case confirmed sent excludes mempool');
  eq(pendingSummary.fees, '0', 'pending case fees paid');
  eq(pendingSummary.pending, 1, 'pending case pending tx count');
  eq(pendingSummary.pendingReceived, '1000000000', 'pending case pendingReceived');
  eq(pendingSummary.pendingSent, '200984609', 'pending case pendingSent');
  eq(pendingSummary.pendingBalance, '799015391', 'pending case signed pendingBalance');
  eq(pendingSummary.projectedBalance, '1000000000', 'pending case projectedBalance 10 XSL');
  eq(pendingSummary.history[0].direction, 'received', 'net-positive consolidation reclassified as received');
  eq(pendingSummary.history[0].amount, 799_015_391, 'net-positive consolidation amount preserved');
  ok(!('raw_hex' in pendingSummary.history[0]), 'raw_hex stripped from history');
  eq(pendingSummary.utxos[0].spending_txid, pendingTxid, 'utxo 1286 tagged as spending by mempool tx');
  eq(pendingSummary.utxos[1].spending_txid, pendingTxid, 'utxo 1282 tagged as spending by mempool tx');
  eq(pendingSummary.pendingOutputs.length, 1, '1 pending output exposed');
  eq(pendingSummary.pendingOutputs[0].amount, 1_000_000_000, 'pending output is 10 XSL');
  eq(pendingSummary.pendingOutputs[0].out_index, 1, 'pending output index preserved');

  // Same consolidation once confirmed in block 1301: received - sent === balance === 10 XSL
  const confirmedSummary = summarizeAddressActivity({
    utxos: [
      {
        outpoint: { height: 1301, tx_index: 1, out_index: 1 },
        txid: pendingTxid,
        amount: 1_000_000_000,
        addr_version: 1,
        addr_hash: targetHash,
        coinbase: false,
        mature: true
      }
    ],
    history: [
      {
        txid: pendingTxid,
        direction: 'sent',
        amount: 799_015_391,
        fee: 2986,
        block_height: 1301,
        timestamp: 1796780000,
        confirmations: 1,
        coinbase: false,
        wallet_inputs: [
          { addr_hash: targetHash, amount: 100_984_609, outpoint: { height: 1282, tx_index: 1, out_index: 0 } },
          { addr_hash: targetHash, amount: 100_000_000, outpoint: { height: 1286, tx_index: 1, out_index: 0 } }
        ],
        wallet_outputs: [{ addr_hash: targetHash, amount: 1_000_000_000, out_index: 1 }],
        external_outputs: [{ addr_hash: extHash, amount: 63_977_914, out_index: 0 }]
      },
      {
        txid: tx1286,
        direction: 'received',
        amount: 100_000_000,
        fee: 763,
        block_height: 1286,
        timestamp: 1796778810,
        confirmations: 16,
        coinbase: false,
        wallet_inputs: [],
        wallet_outputs: [{ addr_hash: targetHash, amount: 100_000_000, out_index: 0 }],
        external_outputs: []
      },
      {
        txid: tx1282,
        direction: 'received',
        amount: 100_984_609,
        fee: 1138,
        block_height: 1282,
        timestamp: 1796777711,
        confirmations: 20,
        coinbase: false,
        wallet_inputs: [],
        wallet_outputs: [{ addr_hash: targetHash, amount: 100_984_609, out_index: 0 }],
        external_outputs: []
      }
    ]
  });

  eq(confirmedSummary.totalBalance, '1000000000', 'confirmed consolidation balance 10 XSL');
  eq(confirmedSummary.received, '1200984609', 'confirmed gross received');
  eq(confirmedSummary.sent, '200984609', 'confirmed gross sent');
  eq(
    (BigInt(confirmedSummary.received) - BigInt(confirmedSummary.sent)).toString(),
    confirmedSummary.totalBalance,
    'confirmed received - sent === balance'
  );
  eq(confirmedSummary.pendingBalance, '0', 'no pending delta once confirmed');
  eq(confirmedSummary.projectedBalance, '1000000000', 'projected equals confirmed once mined');
  eq(confirmedSummary.pendingOutputs.length, 0, 'no pending outputs once confirmed');
  eq(confirmedSummary.utxos[0].spending_txid, null, 'confirmed UTXO not spending');
  eq(confirmedSummary.history[0].direction, 'received', 'confirmed net-positive consolidation stays received');

  // Direction edge cases: coinbase, normal send with change, self-transfer fee burn, net-zero self
  eq(
    classifyAddressHistoryDirection({ coinbase: true, direction: 'mined', wallet_inputs: [], wallet_outputs: [{ amount: 100_000_000 }] }),
    'mined',
    'direction coinbase -> mined'
  );
  eq(
    classifyAddressHistoryDirection({
      coinbase: false,
      direction: 'sent',
      wallet_inputs: [{ amount: 500_000_000 }],
      wallet_outputs: [{ amount: 300_000_000 }],
      external_outputs: [{ amount: 199_999_000 }]
    }),
    'sent',
    'direction net-negative with external output -> sent'
  );
  eq(
    classifyAddressHistoryDirection({
      coinbase: false,
      direction: 'self',
      wallet_inputs: [{ amount: 500_000_000 }],
      wallet_outputs: [{ amount: 499_999_000 }],
      external_outputs: []
    }),
    'self',
    'direction net-negative without external output -> self'
  );
  eq(
    classifyAddressHistoryDirection({
      coinbase: false,
      direction: 'sent',
      wallet_inputs: [{ amount: 200_000_000 }],
      wallet_outputs: [{ amount: 200_000_000 }],
      external_outputs: [{ amount: 50_000_000 }]
    }),
    'self',
    'direction net-zero -> self'
  );

  // Pending outgoing spend reduces projectedBalance cleanly and counts confirmed fees only
  const outgoingSummary = summarizeAddressActivity({
    utxos: [
      { outpoint: { height: 10, tx_index: 1, out_index: 0 }, txid: 'aa'.repeat(32), amount: 300_000_000, mature: true }
    ],
    history: [
      {
        txid: 'bb'.repeat(32),
        direction: 'sent',
        amount: -200_000_000,
        fee: 1500,
        block_height: null,
        coinbase: false,
        wallet_inputs: [{ amount: 300_000_000, outpoint: { height: 10, tx_index: 1, out_index: 0 } }],
        wallet_outputs: [{ amount: 100_000_000, out_index: 1 }],
        external_outputs: [{ amount: 199_998_500, out_index: 0 }]
      },
      {
        txid: 'aa'.repeat(32),
        direction: 'sent',
        amount: -200_000_000,
        fee: 1000,
        block_height: 10,
        coinbase: false,
        wallet_inputs: [{ amount: 500_000_000 }],
        wallet_outputs: [{ amount: 300_000_000, out_index: 0 }],
        external_outputs: [{ amount: 199_999_000, out_index: 1 }]
      },
      {
        txid: 'cc'.repeat(32),
        direction: 'received',
        amount: 500_000_000,
        fee: 500,
        block_height: 5,
        coinbase: false,
        wallet_inputs: [],
        wallet_outputs: [{ amount: 500_000_000, out_index: 0 }],
        external_outputs: []
      }
    ]
  });

  eq(outgoingSummary.totalBalance, '300000000', 'outgoing confirmed balance');
  eq(outgoingSummary.received, '800000000', 'outgoing confirmed gross received (5 + 3 change)');
  eq(outgoingSummary.sent, '500000000', 'outgoing confirmed gross sent');
  eq(outgoingSummary.fees, '1000', 'only confirmed debit fee counted');
  eq(outgoingSummary.pendingBalance, '-200000000', 'pending outgoing delta is negative');
  eq(outgoingSummary.projectedBalance, '100000000', 'projected balance reflects pending spend');
  eq(normalizeAddressHistoryEntry(outgoingSummary.history[0]).direction, 'sent', 'pending net-negative stays sent');
}

// 3D Ecosystem catalog & growth timeline math
{
  const dualWallets = ECOSYSTEM_WALLETS.filter((w) => w.rail === 'dual');
  const ecashWallets = ECOSYSTEM_WALLETS.filter((w) => w.rail === 'ecash');
  const chainWallets = ECOSYSTEM_WALLETS.filter((w) => w.rail === 'chain');
  ok(dualWallets.length >= 2, 'dual-rail wallets present');
  ok(ecashWallets.length >= 1, 'ecash-only wallets present');
  ok(chainWallets.length >= 3, 'chain-only wallets present');
  ok(
    dualWallets.every((w) => w.connectsTo.includes('blockchain') && w.connectsTo.includes('mint-primary')),
    'dual-rail wallets connect to both L1 and L2'
  );
  ok(
    ecashWallets.every((w) => w.connectsTo.includes('mint-primary') && !w.connectsTo.includes('blockchain')),
    'ecash-only wallets connect exclusively to L2 mint'
  );
  ok(
    chainWallets.every((w) => !w.connectsTo.includes('mint-primary')),
    'chain-only wallets do not connect to L2 mint'
  );
  eq(FALLBACK_MINT.guardians.length, 5, 'primary mainnet mint has 5 guardians');
  eq(FALLBACK_MINT.threshold, 4, 'primary mainnet mint uses 4-of-5 BFT threshold');
  ok(ECOSYSTEM_APPS.length >= 5, 'orbiting ecosystem apps defined');
  ok(
    ECOSYSTEM_APPS.some((a) => /^Gaming/i.test(a.category) && a.id === 'app-casino'),
    'gaming casino app defined'
  );
  ok(
    ECOSYSTEM_APPS.some((a) => /^Gaming/i.test(a.category) && a.id === 'app-satoshi-stacks'),
    'gaming poker room app defined'
  );
  ok(ECOSYSTEM_APPS.some((a) => a.id === 'app-p2p-trading'), 'P2P trading post replaces legacy exchange');
  ok(ECOSYSTEM_WALLETS.some((w) => w.id === 'scrumple' && w.rail === 'dual'), 'Scrumple dual-rail wallet defined');
  ok(
    ECOSYSTEM_WALLETS.some((w) => w.id === 'garner-extension' && w.connectsTo.includes('app-electuary')),
    'Garner browser extension wallet defined'
  );
  ok(ECOSYSTEM_HARDWARE.some((h) => h.id === 'hw-ttgo-tdisplay'), 'TTGO T-Display hardware defined');
  ok(
    ECOSYSTEM_SIDECHAINS.some(
      (sc) =>
        sc.id === 'sidechain-sterling' &&
        sc.name === 'Sterling Scruple' &&
        sc.status === 'ACTIVATING' &&
        sc.activation?.stage === 'voting' &&
        sc.connectsTo.includes('blockchain')
    ),
    'Sterling Scruple privacy sidechain defined in activating/voting state'
  );

  const mockEco = {
    nodes: { summary: { totalKnown: 85, reachableCount: 21, countryCount: 9 } },
    chain: { tipHeight: 4801 },
    mining: { networkHashrateHps: 21_000_000 }
  };
  const atGenesis = computeGrowthState(mockEco, 0.0);
  const atLive = computeGrowthState(mockEco, LIVE_TIMELINE_PROGRESS);
  const atFuture = computeGrowthState(mockEco, 1.0);
  ok(atGenesis.nodeCount < atLive.nodeCount, 'node count grows from genesis to live');
  ok(atLive.nodeCount < atFuture.nodeCount, 'node count grows from live to future');
  ok(atGenesis.blockchainRadius < atLive.blockchainRadius, 'L1 sphere expands with nodes');
  ok(atLive.blockchainRadius < atFuture.blockchainRadius, 'L1 sphere continues expanding in future projection');
  eq(atLive.isLive, true, 'LIVE_TIMELINE_PROGRESS reports live state');
  eq(atLive.activeMintCount, 1, 'live state has 1 active mainnet mint');
  eq(atLive.activeSidechainCount, 1, 'live state has 1 active privacy sidechain (Sterling Scruple)');
  eq(atGenesis.activeSidechainCount, 0, 'genesis state predates Sterling Scruple sidechain');
  ok(atFuture.activeMintCount > 1, 'future scale projects multi-mint L2');
}

// Pure-JS BLAKE3-256 (official test vectors across chunk boundaries)
{
  function patternBytes(len) {
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) out[i] = i % 251;
    return out;
  }

  eq(
    blake3Hex(new Uint8Array(0)),
    'af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262',
    'blake3 empty vector'
  );
  eq(
    blake3Hex('abc'),
    '6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85',
    'blake3 "abc" vector'
  );
  eq(
    blake3Hex(patternBytes(1024)),
    '42214739f095a406f3fc83deb889744ac00df831c10daa55189b5d121c855af7',
    'blake3 1024 B (1 chunk) vector'
  );
  eq(
    blake3Hex(patternBytes(1025)),
    'd00278ae47eb27b34faecf67b4fe263f82d5412916c1ffd97c8cb7fb814b8444',
    'blake3 1025 B (2 chunks) vector'
  );
  eq(
    blake3Hex(patternBytes(2048)),
    'e776b6028c7cd22a4d0ba182a8bf62205d2ef576467e838ed6f2529b85fba24a',
    'blake3 2048 B (2 chunks) vector'
  );
  eq(
    blake3Hex(patternBytes(2049)),
    '5f4d72f40d7a5f82b15ca2b2e44b1de3c2ef86c426c95c1af0b6879522563030',
    'blake3 2049 B (3 chunks) vector'
  );
  eq(
    blake3Hex(patternBytes(4097)),
    '9b4052b38f1c5fc8b1f9ff7ac7b27cd242487b3d890d15c96a1c25b8aa0fb995',
    'blake3 4097 B (5 chunks) vector'
  );
  eq(
    blake3Hex(patternBytes(10000)),
    '5f81f9e4ab67627b6b036d5d4e3bc40d9d3daa6fcc2b6dd07ab2bbf0a877da54',
    'blake3 10000 B (10 chunks) vector'
  );
  // Multi-part domain-separated hashing matches concatenated input
  const sample = patternBytes(83);
  const combined = new Uint8Array(15 + 83);
  combined.set(new TextEncoder().encode('scruple-addr-v1'), 0);
  combined.set(sample, 15);
  eq(
    blake3DomainHex('scruple-addr-v1', sample),
    blake3Hex(combined),
    'blake3DomainHex matches concatenated bytes'
  );
}

// Canonical Scruple transaction wire decoder (coinbase, deduplicated v1 spend, v2 2-of-3 multisig)
{
  function concatBytes(...chunks) {
    const total = chunks.reduce((sum, c) => sum + c.length, 0);
    const out = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) {
      out.set(c, pos);
      pos += c.length;
    }
    return out;
  }

  // 1. Coinbase transaction (height 42, 1 v1 output of 1 XSL)
  const cbHash = new Uint8Array(32).fill(0x11);
  const cbBytes = concatBytes(
    Uint8Array.from([1]), // coinbase flag
    encodeVarint(42),
    encodeVarint(1), // 1 output
    Uint8Array.from([1]), // v1
    cbHash,
    encodeVarint(100_000_000)
  );
  const cbHex = bytesToHex(cbBytes);
  const cbDecoded = decodeTransactionHex(cbHex, { network: 'mainnet' });
  ok(cbDecoded !== null, 'decode coinbase tx');
  eq(cbDecoded.isCoinbase, true, 'coinbase flag decoded');
  eq(cbDecoded.coinbaseHeight, 42, 'coinbase height decoded');
  eq(cbDecoded.inputs.length, 0, 'coinbase has 0 inputs');
  eq(cbDecoded.auth.length, 0, 'coinbase has 0 auth');
  eq(cbDecoded.outputs.length, 1, 'coinbase has 1 output');
  eq(cbDecoded.outputs[0].spendingCondition.code, 'P2SQI-v1', 'coinbase v1 spending condition');
  eq(cbDecoded.anatomy.authBytes, 0, 'coinbase auth bytes is 0');
  eq(cbDecoded.anatomy.bodyBytes, cbBytes.length, 'coinbase body bytes matches total');
  eq(cbDecoded.txid, blake3DomainHex('scruple-txid-v1', cbBytes), 'coinbase txid');
  eq(cbDecoded.wtxid, blake3DomainHex('scruple-wtxid-v1', cbBytes), 'coinbase wtxid');

  // 2. Single-Key spend with 2 inputs from the SAME address (auth deduplication!)
  const pk1 = new Uint8Array(PK_LEN).fill(0x21);
  pk1[PK_LEN - 1] = 0x05; // hint_pk = 5 (hint_a = 1, hint_p = 2)
  const sig1 = new Uint8Array(SIG_LEN).fill(0x33);
  sig1[82] = 0x07; // m00 odd -> pivot = m00, mVarLabel = m10
  sig1[173] = 0x0a; // bits = 0b1010 -> m00=0, m01=1, m10=0, m11=1
  sig1[174] = 0x04; // hint_aux
  sig1[175] = 0x06; // hint_chall

  const addrHash1 = deriveV1AddrHash(pk1);
  const outHashA = new Uint8Array(32).fill(0x44);
  const outHashB = new Uint8Array(32).fill(0x55);

  const spendBody = concatBytes(
    Uint8Array.from([0]), // spend flag
    encodeVarint(2), // 2 inputs
    encodeVarint(10), encodeVarint(0), encodeVarint(0),
    encodeVarint(12), encodeVarint(1), encodeVarint(0),
    encodeVarint(2), // 2 outputs (sorted ascending)
    Uint8Array.from([1]), outHashA, encodeVarint(150_000_000),
    Uint8Array.from([2]), outHashB, encodeVarint(49_999_000)
  );
  const spendAuth = concatBytes(
    encodeVarint(1), // 1 deduplicated auth entry
    Uint8Array.from([1]), // tag 1 SingleSig
    pk1,
    sig1
  );
  const spendBytes = concatBytes(spendBody, spendAuth);
  const spendHex = bytesToHex(spendBytes);

  const prevTxA = 'aa'.repeat(32);
  const prevTxB = 'bb'.repeat(32);
  const resolvedInputs = [
    { height: 10, tx_index: 0, out_index: 0, prev_txid: prevTxA, addr_version: 1, addr_hash: addrHash1, amount: 100_000_000 },
    { height: 12, tx_index: 1, out_index: 0, prev_txid: prevTxB, addr_version: 1, addr_hash: addrHash1, amount: 100_000_000 }
  ];
  const spendDecoded = decodeTransactionHex(spendHex, {
    network: 'mainnet',
    resolvedInputs
  });
  ok(spendDecoded !== null, 'decode deduplicated v1 spend tx');
  eq(spendDecoded.isCoinbase, false, 'spend flag is not coinbase');
  eq(spendDecoded.inputs.length, 2, 'spend has 2 inputs');
  eq(spendDecoded.outputs.length, 2, 'spend has 2 outputs');
  eq(spendDecoded.auth.length, 1, 'spend has 1 deduplicated auth');
  eq(spendDecoded.auth[0].wireBytes, 260, 'SingleSig auth is exactly 260 B');
  eq(spendDecoded.auth[0].addr_hash, addrHash1, 'derived v1 addr_hash matches');
  eq(spendDecoded.auth[0].authorizedInputIndices.length, 2, 'single auth covers both inputs');
  eq(spendDecoded.anatomy.dedupEliminatedAuths, 1, 'dedup eliminated 1 duplicate auth');
  eq(spendDecoded.anatomy.dedupSavedBytes, 260, 'dedup saved 260 B');
  eq(spendDecoded.auth[0].pubkey.hintPk, 5, 'SQIsign pubkey hint_pk parsed');
  eq(spendDecoded.auth[0].pubkey.hintA, 1, 'SQIsign pubkey hint_a parsed');
  eq(spendDecoded.auth[0].pubkey.hintP, 2, 'SQIsign pubkey hint_p parsed');
  eq(spendDecoded.auth[0].signature.pivot, 'm00', 'SQIsign compressed sig odd pivot detected');
  eq(spendDecoded.auth[0].signature.mVarLabel, 'm10', 'SQIsign compressed sig m_var label');
  eq(spendDecoded.auth[0].signature.bitsFlags.m01, 1, 'SQIsign compressed sig bit flag m01');
  eq(spendDecoded.auth[0].signature.hintAux, 4, 'SQIsign compressed sig hint_aux');
  eq(spendDecoded.auth[0].signature.hintChall, 6, 'SQIsign compressed sig hint_chall');
  eq(spendDecoded.outputs[1].spendingCondition.code, 'P2MS-SQI-v2', 'output #1 is v2 multisig condition');
  ok(spendDecoded.sighash !== null && spendDecoded.sighash.length === 64, 'sighash computed when prev_txid present');
  eq(spendDecoded.sighash, computeSighashHex(spendDecoded.txid, resolvedInputs), 'sighash matches helper');
  eq(spendDecoded.checks.inputsCanonicalSorted, true, 'inputs canonically sorted');
  eq(spendDecoded.checks.outputsCanonicalSorted, true, 'outputs canonically sorted');
  eq(spendDecoded.checks.authCanonicalSorted, true, 'auth canonically sorted');
  eq(spendDecoded.checks.authMatchesInputs, true, 'auth matches spent UTXOs 1-to-1');

  // 3. Native 2-of-3 Multisig transaction (tag 2, 4 + 3*83 + 2*177 = 607 B)
  const msPk0 = new Uint8Array(PK_LEN).fill(0x10);
  const msPk1 = new Uint8Array(PK_LEN).fill(0x20);
  const msPk2 = new Uint8Array(PK_LEN).fill(0x30);
  const msSig0 = new Uint8Array(SIG_LEN).fill(0xaa);
  const msSig2 = new Uint8Array(SIG_LEN).fill(0xbb);
  const msAddrHash = deriveV2AddrHash(2, [msPk0, msPk1, msPk2]);

  const msBytes = concatBytes(
    Uint8Array.from([0]), // spend flag
    encodeVarint(1), // 1 input
    encodeVarint(50), encodeVarint(2), encodeVarint(1),
    encodeVarint(1), // 1 output
    Uint8Array.from([1]), outHashA, encodeVarint(99_999_000),
    encodeVarint(1), // 1 multisig auth
    Uint8Array.from([2, 2, 3]), // tag=2, threshold=2, n=3
    msPk0, msPk1, msPk2,
    Uint8Array.from([2]), // m=2 sigs
    Uint8Array.from([0]), msSig0, // signer #0
    Uint8Array.from([2]), msSig2 // signer #2
  );
  const msDecoded = decodeTransactionHex(bytesToHex(msBytes), {
    network: 'mainnet',
    resolvedInputs: [
      { height: 50, tx_index: 2, out_index: 1, addr_version: 2, addr_hash: msAddrHash, amount: 100_000_000 }
    ]
  });
  ok(msDecoded !== null, 'decode 2-of-3 multisig tx');
  eq(msDecoded.auth[0].kind, 'multisig', 'multisig auth kind');
  eq(msDecoded.auth[0].wireBytes, 607, '2-of-3 multisig auth is exactly 607 B');
  eq(msDecoded.auth[0].addr_hash, msAddrHash, 'derived v2 multisig addr_hash matches');
  ok(msDecoded.auth[0].address.startsWith('xsl1z'), 'multisig bech32m address starts with xsl1z');
  eq(msDecoded.auth[0].multisig.threshold, 2, 'multisig threshold 2');
  eq(msDecoded.auth[0].multisig.keyCount, 3, 'multisig keyCount 3');
  eq(msDecoded.auth[0].multisig.cosigners[0].signed, true, 'cosigner #0 signed');
  eq(msDecoded.auth[0].multisig.cosigners[1].signed, false, 'cosigner #1 did not sign');
  eq(msDecoded.auth[0].multisig.cosigners[2].signed, true, 'cosigner #2 signed');
  eq(msDecoded.auth[0].multisig.signatures[1].signerIndex, 2, 'second sig belongs to signer #2');
  eq(msDecoded.inputs[0].spendingCondition.shortLabel, 'v2 2-of-3 Multisig', 'input carries resolved M-of-N label');
  eq(msDecoded.checks.multisigOrderingValid, true, 'multisig pubkeys & signer indices canonical');
  eq(msDecoded.checks.authMatchesInputs, true, 'multisig auth matches spent v2 UTXO');

  // 4. Extract individual tx hex from raw serialized block (85 B header + 2 txs)
  const fakeHeader = new Uint8Array(85).fill(0x01);
  const fakeBlock = concatBytes(fakeHeader, encodeVarint(2), cbBytes, spendBytes);
  const fakeBlockHex = bytesToHex(fakeBlock);
  eq(extractTxHexFromBlockHex(fakeBlockHex, 0), cbHex, 'extract tx #0 (coinbase) from block hex');
  eq(extractTxHexFromBlockHex(fakeBlockHex, 1), spendHex, 'extract tx #1 (spend) from block hex');
  eq(extractTxHexFromBlockHex(fakeBlockHex, 2), null, 'out-of-range block tx index returns null');

  // 5. Reject malformed / trailing-byte / non-canonical varint hex
  eq(decodeTransactionHex(cbHex + '00'), null, 'trailing byte rejected');
  eq(decodeTransactionHex('018000'), null, 'non-canonical varint rejected');
  eq(decodeTransactionHex('not-hex'), null, 'non-hex rejected');
}

// Address QR code SVG generation
{
  const sampleHash = 'ab'.repeat(32);
  const sampleBech32m = formatAddressBech32m('mainnet', 1, sampleHash);
  const sampleLegacy = formatAddressLegacy(2, sampleHash);

  eq(buildQrSvgData(''), null, 'empty QR input returns null');
  eq(buildQrSvgData('   '), null, 'whitespace QR input returns null');
  eq(buildQrSvgData(null), null, 'null QR input returns null');
  eq(buildQrSvgMarkup(''), null, 'empty QR markup returns null');

  for (const [label, addr] of [
    ['bech32m mainnet', sampleBech32m],
    ['legacy multisig', sampleLegacy]
  ]) {
    const qr = buildQrSvgData(addr);
    ok(qr !== null, `buildQrSvgData succeeds for ${label}`);
    eq(qr.value, addr, `buildQrSvgData preserves exact ${label} string`);
    eq(qr.border, 4, `buildQrSvgData applies 4-module quiet zone for ${label}`);
    eq(qr.ecc, 'M', `buildQrSvgData uses M error correction for ${label}`);
    ok(qr.version >= 4 && qr.size > 33, `QR matrix dimensions plausible for ${label}`);
    ok(qr.pathData.startsWith('M') && qr.pathData.endsWith('z'), `QR SVG path valid for ${label}`);

    // Reconstruct every dark module from run-length path commands and compare cell-for-cell against uqr.
    const raw = encodeRawQr(addr, { ecc: 'M', border: 4 });
    eq(qr.size, raw.size, `QR size matches raw uqr matrix for ${label}`);
    const grid = Array.from({ length: qr.size }, () => new Array(qr.size).fill(false));
    const cmdRe = /M(\d+),(\d+)h(\d+)v1h-\3z/g;
    let matched = '';
    for (const match of qr.pathData.matchAll(cmdRe)) {
      matched += match[0];
      const x0 = Number(match[1]);
      const y = Number(match[2]);
      const run = Number(match[3]);
      for (let x = x0; x < x0 + run; x += 1) {
        grid[y][x] = true;
      }
    }
    eq(matched.length, qr.pathData.length, `QR path contains only expected run-length spans for ${label}`);
    let mismatches = 0;
    for (let y = 0; y < raw.size; y += 1) {
      for (let x = 0; x < raw.size; x += 1) {
        if (Boolean(raw.data[y][x]) !== grid[y][x]) mismatches += 1;
      }
    }
    eq(mismatches, 0, `run-length SVG path matches raw QR matrix 100% for ${label}`);

    const svg = buildQrSvgMarkup(addr, { size: 512 });
    ok(typeof svg === 'string' && svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), `standalone SVG header for ${label}`);
    ok(svg.includes(`viewBox="0 0 ${qr.size} ${qr.size}"`), `standalone SVG viewBox matches for ${label}`);
    ok(svg.includes(addr), `standalone SVG embeds address title for ${label}`);
    ok(svg.includes('shape-rendering="crispEdges"'), `standalone SVG uses crispEdges for ${label}`);
  }
}

console.log(`unit verification passed (${checks} assertions)`);
