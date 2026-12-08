import {
  ANNUAL_EMISSION_XSL,
  BLOCK_REWARD_GRAINS,
  circulatingSupplyGrains,
  emittedSupplyGrains,
  feeStats,
  formatAddressBech32m,
  formatAddressLegacy,
  hexFromBytes,
  isHex64,
  MAX_BLOCK_BYTES,
  mempoolStats,
  networkAddressHrp,
  networkStats,
  normalizeNetwork,
  parseAddressDetailed,
  workFromBits,
  workFromHex,
  workToHex
} from '$lib/format.js';
import { publicConfig } from './config.js';
import { isUnknownMethod, rpc, RpcError } from './rpc.js';

export class ExplorerError extends Error {
  /**
   * @param {string} message
   * @param {string} code
   * @param {number} status
   */
  constructor(message, code = 'rpc', status = 502) {
    super(message);
    this.name = 'ExplorerError';
    this.code = code;
    this.status = status;
  }
}

export function toExplorerError(error) {
  if (error instanceof ExplorerError) return error;
  if (error instanceof RpcError) {
    const status =
      error.code === 'notfound' ? 404 : error.code === 'badrequest' ? 400 : error.code === 'config' ? 503 : 502;
    return new ExplorerError(error.message, error.code, status);
  }
  return new ExplorerError(error?.message ?? 'Unexpected explorer error.', 'unknown', 500);
}

const cache = new Map();

function cacheGet(key) {
  const entry = cache.get(key);
  if (entry && entry.expires > Date.now()) return entry.value;
  cache.delete(key);
  return null;
}

function cached(key, ttlMs, fn) {
  const hit = cacheGet(key);
  if (hit) return hit;
  const promise = fn();
  cache.set(key, { expires: Date.now() + ttlMs, value: promise });
  promise.catch(() => cache.delete(key));
  return promise;
}

/** Clear cached mempool and chain-tip visualization entries when mempool changes. */
export function invalidateMempoolCache() {
  for (const key of cache.keys()) {
    if (
      key === 'info' ||
      key === 'mempool' ||
      key.startsWith('tx:') ||
      key.startsWith('address:') ||
      key.startsWith('chainviz:')
    ) {
      cache.delete(key);
    }
  }
}

/** Clear all volatile chain caches immediately when a new block or reorg is observed. */
export function invalidateChainCache() {
  for (const key of cache.keys()) {
    if (
      key === 'info' ||
      key === 'mempool' ||
      key.startsWith('headers:') ||
      key.startsWith('chainviz:') ||
      key.startsWith('tx:') ||
      key.startsWith('address:') ||
      key.startsWith('block:')
    ) {
      cache.delete(key);
    }
  }
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, limit), items.length) }, () => worker())
  );
  return results;
}

function clampCount(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function headerFromBlock(block) {
  const work = workFromBits(block.target_bits);
  return {
    height: block.height,
    hash: block.hash,
    prev_hash: block.prev_hash,
    merkle_root: block.merkle_root,
    timestamp: block.timestamp,
    target_bits: block.target_bits,
    nonce: block.nonce,
    work: workToHex(work),
    tx_count: block.tx_count,
    bytes: block.bytes
  };
}

function sumAmounts(items, selector) {
  let total = 0n;
  for (const item of items ?? []) {
    const value = selector(item);
    try {
      total += BigInt(value ?? 0);
    } catch {
      // Ignore non-numeric values rather than failing the page.
    }
  }
  return total;
}

const CHAIN_CONFIRMED_LIMIT = 8;

/**
 * Pack mempool transactions into projected 1 MB blocks by descending fee rate.
 * These are not mined blocks; they show how the local mempool could fill the next
 * blocks. An empty mempool returns one empty projected block for the visualization.
 */
export function projectMempoolBlocks(mempool) {
  const txs = Array.isArray(mempool?.txs) ? [...mempool.txs] : [];
  if (txs.length === 0) {
    return [
      {
        index: 0,
        txs: [],
        tx_count: 0,
        bytes: 0,
        total_fees: 0,
        fee_rate: 0,
        empty: true
      }
    ];
  }

  txs.sort((a, b) => (Number(b.fee_per_byte) || 0) - (Number(a.fee_per_byte) || 0));
  const blocks = [];
  let current = { txs: [], bytes: 0, total_fees: 0 };

  function flush() {
    if (current.txs.length === 0) return;
    blocks.push({
      index: blocks.length,
      txs: current.txs,
      tx_count: current.txs.length,
      bytes: current.bytes,
      total_fees: current.total_fees,
      fee_rate: current.bytes > 0 ? current.total_fees / current.bytes : 0,
      empty: false
    });
    current = { txs: [], bytes: 0, total_fees: 0 };
  }

  for (const tx of txs) {
    const txBytes = Number(tx.bytes) || 0;
    if (current.txs.length > 0 && current.bytes + txBytes > MAX_BLOCK_BYTES) flush();
    current.txs.push(tx);
    current.bytes += txBytes;
    current.total_fees += Number(tx.fee) || 0;
    if (current.bytes >= MAX_BLOCK_BYTES) flush();
  }
  flush();
  return blocks;
}

function computeFeeSummary(nonCoinbaseTxs) {
  const rates = nonCoinbaseTxs
    .map((tx) => {
      const explicit = Number(tx.fee_per_byte);
      if (Number.isFinite(explicit) && explicit >= 0) return explicit;
      const bytes = Number(tx.bytes) || 0;
      const fee = Number(tx.fee) || 0;
      return bytes > 0 ? fee / bytes : 0;
    })
    .filter((r) => Number.isFinite(r) && r >= 0)
    .sort((a, b) => a - b);

  if (rates.length === 0) {
    return { median: null, min: null, max: null };
  }
  const mid = Math.floor(rates.length / 2);
  const median =
    rates.length % 2 === 1 ? rates[mid] : (rates[mid - 1] + rates[mid]) / 2;
  return {
    median,
    min: rates[0],
    max: rates[rates.length - 1]
  };
}

function blockMetric(block, header) {
  const txs = Array.isArray(block?.txs) ? block.txs : [];
  const decoded = txs.length > 0;
  const nonCoinbase = txs.filter((tx) => !tx.is_coinbase);
  const totalFees = nonCoinbase.reduce((sum, tx) => sum + (Number(tx.fee) || 0), 0);
  const totalBytes = nonCoinbase.reduce((sum, tx) => sum + (Number(tx.bytes) || 0), 0);
  const feeSummary = decoded ? computeFeeSummary(nonCoinbase) : { median: null, min: null, max: null };
  return {
    height: Number(block?.height ?? header?.height ?? 0),
    hash: block?.hash ?? header?.hash ?? '',
    timestamp: Number(block?.timestamp ?? header?.timestamp ?? 0),
    tx_count: Number(block?.tx_count ?? header?.tx_count ?? 0),
    bytes: Number(block?.bytes ?? header?.bytes ?? 0),
    fee_rate: decoded ? (totalBytes > 0 ? totalFees / totalBytes : 0) : null,
    median_fee_rate: feeSummary.median,
    min_fee_rate: feeSummary.min,
    max_fee_rate: feeSummary.max,
    total_fees: decoded ? totalFees : null,
    decoded,
    coinbase_only: decoded && nonCoinbase.length === 0
  };
}

/** Build the home-page chain visualization: pending projected blocks and confirmed block metrics. */
export async function getChainVisualization({ headers, mempool, info }) {
  const confirmedHeaders = (headers ?? [])
    .filter((header) => header && Number.isFinite(Number(header.height)))
    .sort((a, b) => Number(b.height) - Number(a.height))
    .slice(0, CHAIN_CONFIRMED_LIMIT);

  const cacheKey = `chainviz:${info?.height ?? 0}:${confirmedHeaders
    .map((header) => header.height)
    .join(',')}`;

  const confirmedBlocks =
    confirmedHeaders.length === 0
      ? []
      : await cached(cacheKey, 10_000, () =>
          mapLimit(confirmedHeaders, 4, async (header) => {
            try {
              const block = await getBlockRaw({ height: header.height, verbose: true });
              return blockMetric(block, header);
            } catch {
              return blockMetric(null, header);
            }
          })
        );

  const pendingBlocks = projectMempoolBlocks(mempool);
  return {
    confirmedBlocks,
    pendingBlocks,
    blockCapBytes: MAX_BLOCK_BYTES,
    mempoolSummary: {
      count: Number(mempool?.count ?? 0),
      bytes: Number(mempool?.bytes ?? 0),
      totalFees: (mempool?.txs ?? []).reduce((sum, tx) => sum + (Number(tx.fee) || 0), 0)
    }
  };
}

export async function getInfo() {
  return cached('info', 1_000, () => rpc('info'));
}

export async function getMempool() {
  return cached('mempool', 1_500, () => rpc('mempool'));
}

async function getBlockRaw({ height, hash, verbose = false }) {
  const params = {};
  if (height !== undefined && height !== null) params.height = Number(height);
  if (hash) params.hash = String(hash).toLowerCase();
  if (verbose) params.verbose = true;
  const key = `block:${params.height ?? params.hash}:${verbose ? 'verbose' : 'raw'}`;
  return cached(key, 3_000, () => rpc('get_block', params));
}

/**
 * Fetch a contiguous header window. Uses the native `get_headers` RPC when the
 * node supports it, and falls back to individual `get_block` calls for older
 * node builds that predate the explorer RPCs.
 */
export async function getHeadersRange({ fromHeight, count = 100 } = {}) {
  const safeCount = clampCount(count, 100, 1, 2000);
  const params = { count: safeCount };
  if (fromHeight !== undefined && fromHeight !== null) {
    params.from_height = Math.max(0, Math.trunc(Number(fromHeight)));
  }
  const key = `headers:${params.from_height ?? 'tip'}:${safeCount}`;
  try {
    const result = await cached(key, 2_000, () => rpc('get_headers', params));
    return {
      tip_height: Number(result.tip_height),
      headers: Array.isArray(result.headers) ? result.headers : [],
      source: 'get_headers'
    };
  } catch (error) {
    if (!isUnknownMethod(error)) throw error;
    const info = await getInfo();
    const tip = Number(info.height);
    const start =
      params.from_height !== undefined
        ? Math.min(Math.max(0, params.from_height), tip)
        : Math.max(0, tip - safeCount + 1);
    const end = Math.min(tip, start + safeCount - 1);
    const heights = [];
    for (let h = start; h <= end; h += 1) heights.push(h);
    const blocks = await mapLimit(heights, 5, (height) => getBlockRaw({ height }));
    return {
      tip_height: tip,
      headers: blocks.map(headerFromBlock),
      source: 'get_block-fallback'
    };
  }
}

/** Paginated block list. `before` is an exclusive upper bound; `after` is a lower bound. */
export async function getBlocksPage({ before, after, count = 20 } = {}) {
  const safeCount = clampCount(count, 20, 1, 50);
  const info = await getInfo();
  const tip = Number(info.height);
  let start;
  let end;
  if (after !== undefined && after !== null && Number.isFinite(Number(after))) {
    start = Math.min(Math.max(0, Math.trunc(Number(after))), tip);
    end = Math.min(tip, start + safeCount - 1);
  } else if (before !== undefined && before !== null && Number.isFinite(Number(before))) {
    end = Math.min(tip, Math.trunc(Number(before)) - 1);
    start = Math.max(0, end - safeCount + 1);
  } else {
    end = tip;
    start = Math.max(0, end - safeCount + 1);
  }
  if (end < 0 || start > tip) {
    return {
      blocks: [],
      tip,
      start,
      end,
      olderBefore: null,
      newerAfter: null,
      source: 'empty'
    };
  }
  const result = await getHeadersRange({ fromHeight: start, count: end - start + 1 });
  const blocks = result.headers
    .filter((header) => Number(header.height) >= start && Number(header.height) <= end)
    .sort((a, b) => Number(b.height) - Number(a.height));
  return {
    blocks,
    tip,
    start,
    end,
    olderBefore: start > 0 ? start : null,
    newerAfter: end < tip ? end + 1 : null,
    source: result.source
  };
}

function normalizeTx(tx, blockMeta = {}) {
  const isCoinbase = Boolean(tx.is_coinbase);
  const inputs = Array.isArray(tx.inputs) ? tx.inputs : [];
  const outputs = Array.isArray(tx.outputs) ? tx.outputs : [];
  const inputTotal = sumAmounts(inputs, (input) => input.amount);
  const outputTotal = sumAmounts(outputs, (output) => output.amount);
  return {
    ...tx,
    ...blockMeta,
    is_coinbase: isCoinbase,
    inputs,
    outputs,
    input_count: inputs.length,
    output_count: outputs.length,
    input_total: inputTotal.toString(),
    output_total: outputTotal.toString(),
    decoded: inputs.length > 0 || outputs.length > 0 || isCoinbase
  };
}

/** Fetch a block with decoded transactions when the node supports verbose mode. */
export async function getBlockDetail(identifier) {
  const raw = String(identifier ?? '').trim();
  let params;
  if (/^\d+$/.test(raw)) {
    params = { height: Number(raw) };
  } else if (isHex64(raw)) {
    params = { hash: raw.toLowerCase() };
  } else {
    throw new ExplorerError('Block identifier must be a height or a 64-character hash.', 'badrequest', 400);
  }

  let block;
  let info;
  try {
    [block, info] = await Promise.all([
      getBlockRaw({ ...params, verbose: true }),
      getInfo()
    ]);
  } catch (error) {
    const mapped = toExplorerError(error);
    if (/not found|pruned/i.test(mapped.message)) {
      throw new ExplorerError(mapped.message, 'notfound', 404);
    }
    throw mapped;
  }

  const height = Number(block.height);
  const tip = Number(info.height);
  const confirmations = height <= tip ? tip - height + 1 : 0;
  const txs = Array.isArray(block.txs)
    ? block.txs.map((tx) =>
        normalizeTx(tx, {
          block_height: height,
          block_hash: block.hash,
          timestamp: block.timestamp
        })
      )
    : [];
  const decoded = txs.length > 0;
  const coinbase = txs.find((tx) => tx.is_coinbase) ?? txs.find((tx) => tx.tx_index === 0) ?? null;
  const nonCoinbase = txs.filter((tx) => !tx.is_coinbase);
  const fees = sumAmounts(nonCoinbase, (tx) => tx.fee);
  const coinbaseValue = coinbase
    ? sumAmounts(coinbase.outputs, (output) => output.amount)
    : null;
  const work = workFromBits(block.target_bits);
  const subsidy = BigInt(info.block_reward ?? Number(BLOCK_REWARD_GRAINS));
  const nonCoinbaseBytes = nonCoinbase.reduce((sum, tx) => sum + (Number(tx.bytes) || 0), 0);
  const avgFeeRate = nonCoinbaseBytes > 0 ? Number(fees) / nonCoinbaseBytes : 0;
  const feeSummary = decoded ? computeFeeSummary(nonCoinbase) : { median: null, min: null, max: null };

  // Build a lightweight surrounding block ribbon (mempool + recent blocks if near tip,
  // or a centered historical header window for older blocks).
  let ribbon = null;
  try {
    const nearTip = tip - height < CHAIN_CONFIRMED_LIMIT - 1;
    if (nearTip) {
      const [headersRes, mempoolRes] = await Promise.allSettled([
        getHeadersRange({ count: CHAIN_CONFIRMED_LIMIT }),
        getMempool()
      ]);
      const headers = headersRes.status === 'fulfilled' ? headersRes.value.headers : [];
      const mp = mempoolRes.status === 'fulfilled' ? mempoolRes.value : { count: 0, bytes: 0, txs: [] };
      ribbon = await getChainVisualization({ headers, mempool: mp, info });
    } else {
      const windowStart = Math.max(0, height - 4);
      const windowCount = Math.min(9, tip - windowStart + 1);
      const headersRes = await getHeadersRange({ fromHeight: windowStart, count: windowCount });
      const confirmedBlocks = headersRes.headers
        .slice()
        .sort((a, b) => Number(b.height) - Number(a.height))
        .map((h) =>
          Number(h.height) === height
            ? blockMetric(block, h)
            : blockMetric(null, h)
        );
      ribbon = {
        confirmedBlocks,
        pendingBlocks: [],
        blockCapBytes: MAX_BLOCK_BYTES,
        historical: true
      };
    }
  } catch {
    ribbon = null;
  }

  return {
    block: {
      ...block,
      txs,
      decoded
    },
    meta: {
      height,
      hash: block.hash,
      confirmations,
      ageTimestamp: block.timestamp,
      work: work === null ? null : work.toString(),
      workHex: workToHex(work),
      targetBits: block.target_bits,
      miner: coinbase?.outputs?.[0]?.address ?? null,
      coinbaseTxid: coinbase?.txid ?? block.txids?.[0] ?? null,
      coinbaseValue: coinbaseValue === null ? null : coinbaseValue.toString(),
      fees: fees.toString(),
      avgFeeRate,
      medianFeeRate: feeSummary.median,
      minFeeRate: feeSummary.min,
      maxFeeRate: feeSummary.max,
      subsidy: subsidy.toString(),
      rewardTotal:
        coinbaseValue === null ? null : (subsidy + fees).toString(),
      prevHeight: height > 0 ? height - 1 : null,
      nextHeight: height < tip ? height + 1 : null,
      txCount: Number(block.tx_count),
      size: Number(block.bytes),
      decoded
    },
    ribbon,
    info,
    config: publicConfig()
  };
}

async function scanTxFromBlocks(txid, maxBlocks = 1000) {
  const info = await getInfo();
  const tip = Number(info.height);
  const floor = Math.max(0, tip - maxBlocks + 1);
  for (let height = tip; height >= floor; height -= 1) {
    let block;
    try {
      block = await getBlockRaw({ height, verbose: true });
    } catch {
      continue;
    }
    if (!Array.isArray(block.txs) || block.txs.length === 0) continue;
    const index = block.txs.findIndex((tx) => tx.txid === txid);
    if (index === -1) continue;
    const tx = normalizeTx(block.txs[index], {
      block_height: height,
      block_hash: block.hash,
      timestamp: block.timestamp,
      confirmations: tip - height + 1,
      status: 'confirmed',
      raw_hex: null
    });
    return {
      ...tx,
      txid,
      tx_index: index,
      summary_only: false,
      lookup: 'block-scan'
    };
  }
  return null;
}

async function fallbackTxLookup(txid) {
  let mempool;
  try {
    mempool = await getMempool();
  } catch {
    mempool = { txs: [] };
  }
  const pending = (mempool.txs ?? []).find((tx) => tx.txid === txid);
  if (pending) {
    return {
      txid,
      wtxid: null,
      status: 'mempool',
      confirmations: 0,
      block_height: null,
      block_hash: null,
      tx_index: null,
      timestamp: null,
      is_coinbase: false,
      bytes: pending.bytes,
      fee: pending.fee,
      fee_per_byte: pending.fee_per_byte,
      inputs: [],
      outputs: [],
      input_count: pending.inputs,
      output_count: pending.outputs,
      input_total: null,
      output_total: null,
      raw_hex: null,
      summary_only: true,
      decoded: false,
      lookup: 'mempool-summary'
    };
  }

  const scanned = await scanTxFromBlocks(txid);
  if (scanned) return scanned;

  throw new ExplorerError(
    `Transaction ${txid} was not found in the mempool or the last ${1000} blocks. ` +
      'Start the node with --txindex for indexed historical lookups.',
    'notfound',
    404
  );
}

/** Fetch a transaction, falling back to a block scan for nodes without --txindex. */
export async function getTxDetail(txid) {
  const raw = String(txid ?? '').trim().toLowerCase();
  if (!isHex64(raw)) {
    throw new ExplorerError('Transaction ID must be 64 hex characters.', 'badrequest', 400);
  }

  let tx;
  try {
    tx = await cached(`tx:${raw}`, 2_000, () => rpc('get_tx', { txid: raw }));
  } catch (error) {
    if (
      isUnknownMethod(error) ||
      /--txindex|transaction not found|not found in mempool/i.test(error?.message ?? '')
    ) {
      tx = await fallbackTxLookup(raw);
    } else {
      throw toExplorerError(error);
    }
  }

  const normalized = normalizeTx(tx, {
    block_height: tx.block_height ?? null,
    block_hash: tx.block_hash ?? null,
    timestamp: tx.timestamp ?? null,
    confirmations: tx.confirmations ?? 0,
    status: tx.status ?? (tx.block_height == null ? 'mempool' : 'confirmed'),
    raw_hex: tx.raw_hex ?? null
  });
  const inputTotal = normalized.input_total;
  const outputTotal = normalized.output_total;
  return {
    tx: {
      ...normalized,
      summary_only: Boolean(tx.summary_only),
      lookup: tx.lookup ?? 'get_tx'
    },
    inputTotal,
    outputTotal,
    config: publicConfig()
  };
}

/** Fetch address balance, UTXOs, and transaction history for a Bech32m or legacy address. */
export async function getAddressDetail(address) {
  const parsed = parseAddressDetailed(address);
  if (!parsed.ok) {
    throw new ExplorerError(parsed.error, 'badrequest', 400);
  }

  let activeNetwork = null;
  try {
    const info = await getInfo();
    activeNetwork = normalizeNetwork(info?.network);
  } catch (error) {
    // Let the RPC calls below surface connectivity/config errors if needed,
    // except when we need activeNetwork to guard a cross-network Bech32m lookup.
    if (parsed.network) throw toExplorerError(error);
  }

  if (parsed.network && activeNetwork && parsed.network !== activeNetwork) {
    const expectedHrp = networkAddressHrp(activeNetwork);
    throw new ExplorerError(
      `Address is for ${parsed.network} (${parsed.hrp}1…), but this explorer is connected to ${activeNetwork} (${expectedHrp}1…).`,
      'badrequest',
      400
    );
  }

  const effectiveNetwork = activeNetwork ?? parsed.network ?? null;
  const bech32m =
    parsed.bech32m ??
    (effectiveNetwork ? formatAddressBech32m(effectiveNetwork, parsed.version, parsed.hash) : null);
  const legacy = parsed.legacy ?? formatAddressLegacy(parsed.version, parsed.hash);

  const key = `address:${parsed.address}`;
  return cached(key, 10_000, async () => {
    const [historyResult, utxoResult] = await Promise.allSettled([
      rpc('address_history', { addr_hashes: [parsed.hash], include_mempool: true }),
      rpc('utxos', { addr_hashes: [parsed.hash] })
    ]);

    let historyUnavailable = false;
    let history = [];
    if (historyResult.status === 'fulfilled') {
      history = Array.isArray(historyResult.value) ? historyResult.value : [];
    } else if (isUnknownMethod(historyResult.reason)) {
      historyUnavailable = true;
    } else {
      throw toExplorerError(historyResult.reason);
    }

    let utxos = [];
    if (utxoResult.status === 'fulfilled') {
      utxos = (Array.isArray(utxoResult.value) ? utxoResult.value : []).map((entry) => ({
        outpoint: entry.outpoint,
        txid: hexFromBytes(entry.utxo?.txid),
        amount: entry.utxo?.output?.amount ?? null,
        addr_version: entry.utxo?.output?.addr_version ?? null,
        addr_hash: hexFromBytes(entry.utxo?.output?.addr_hash),
        coinbase: Boolean(entry.utxo?.is_coinbase),
        mature: Boolean(entry.mature)
      }));
    } else {
      throw toExplorerError(utxoResult.reason);
    }

    const cleanHistory = history
      .map(({ raw_hex, ...entry }) => entry)
      .sort((a, b) => {
        const aPending = a.block_height == null;
        const bPending = b.block_height == null;
        if (aPending !== bPending) return aPending ? -1 : 1;
        return Number(b.block_height ?? 0) - Number(a.block_height ?? 0);
      });

    const matureBalance = sumAmounts(utxos.filter((u) => u.mature), (u) => u.amount);
    const immatureBalance = sumAmounts(utxos.filter((u) => !u.mature), (u) => u.amount);
    const totalBalance = matureBalance + immatureBalance;
    const received = sumAmounts(
      cleanHistory.filter((entry) => Number(entry.amount) > 0),
      (entry) => entry.amount
    );
    const sent = sumAmounts(
      cleanHistory.filter((entry) => Number(entry.amount) < 0),
      (entry) => -Number(entry.amount)
    );
    // Only debit entries represent fees this address actually paid. A received
    // transaction's fee belongs to the sender, not to this address.
    const fees = sumAmounts(
      cleanHistory.filter((entry) => Number(entry.amount) < 0),
      (entry) => entry.fee
    );
    const pending = cleanHistory.filter((entry) => entry.block_height == null).length;

    return {
      address: parsed.address,
      format: parsed.format,
      network: effectiveNetwork,
      bech32m,
      legacy,
      prefix: parsed.prefix,
      version: parsed.version,
      hash: parsed.hash,
      balance: matureBalance.toString(),
      immature: immatureBalance.toString(),
      totalBalance: totalBalance.toString(),
      received: received.toString(),
      sent: sent.toString(),
      fees: fees.toString(),
      txCount: cleanHistory.length,
      pending,
      utxoCount: utxos.length,
      utxos: utxos.sort((a, b) => Number(b.outpoint?.height ?? 0) - Number(a.outpoint?.height ?? 0)),
      history: cleanHistory,
      historyUnavailable,
      config: publicConfig()
    };
  });
}

/** Resolve a search query into an explorer route. */
export async function search(query) {
  const raw = String(query ?? '').trim();
  if (!raw) return { type: null, message: 'Enter a block height, block hash, transaction ID, or address.' };

  const numeric = raw.replace(/,/g, '');
  if (/^\d+$/.test(numeric)) {
    const height = Number(numeric);
    const info = await getInfo();
    const tip = Number(info.height);
    if (height <= tip) {
      return {
        type: 'block',
        href: `/block/${height}`,
        label: `Block #${height}`,
        message: `Block ${height}`
      };
    }
    return {
      type: null,
      message: `Block height ${height} is above the current tip (${tip}).`
    };
  }

  const address = parseAddressDetailed(raw);
  if (address.ok) {
    if (address.network) {
      const info = await getInfo();
      const activeNetwork = normalizeNetwork(info?.network);
      if (activeNetwork && address.network !== activeNetwork) {
        const expectedHrp = networkAddressHrp(activeNetwork);
        return {
          type: null,
          message: `Address is for ${address.network} (${address.hrp}1…), but this explorer is connected to ${activeNetwork} (${expectedHrp}1…).`
        };
      }
    }
    return {
      type: 'address',
      href: `/address/${address.address}`,
      label: address.address,
      message: `Address ${address.address}`
    };
  }
  if (address.isAddressLike) {
    return {
      type: null,
      message: address.error
    };
  }

  if (isHex64(raw)) {
    const hash = raw.toLowerCase();
    try {
      const block = await getBlockRaw({ hash, verbose: false });
      return {
        type: 'block',
        href: `/block/${block.hash}`,
        label: `Block #${block.height}`,
        message: `Block ${block.height}`
      };
    } catch (error) {
      const mapped = toExplorerError(error);
      if (!/not found/i.test(mapped.message)) throw mapped;
      // Not a block hash; try the transaction lookup below.
    }
    try {
      const result = await getTxDetail(hash);
      return {
        type: 'tx',
        href: `/tx/${hash}`,
        label: hash,
        message: result.tx.status === 'mempool' ? 'Mempool transaction' : 'Confirmed transaction'
      };
    } catch (error) {
      const mapped = toExplorerError(error);
      if (mapped.code !== 'notfound' && !/not found/i.test(mapped.message)) throw mapped;
      // Fall through to the friendly message.
    }
    return {
      type: null,
      message: `No block or transaction matches ${hash}.`
    };
  }

  return {
    type: null,
    message: `No match for “${raw}”. Try a block height, 64-character hash, transaction ID, or Bech32m (xsl1…/txsl1…/dxsl1…) or legacy (xsl1:/xsl2:) address.`
  };
}

/** Aggregated data for the live dashboard. */
export async function getDashboard() {
  const info = await getInfo();
  const [headersResult, mempoolResult] = await Promise.allSettled([
    getHeadersRange({ count: 16 }),
    getMempool()
  ]);

  const errors = [];
  let headers = [];
  let headerSource = null;
  if (headersResult.status === 'fulfilled') {
    headers = headersResult.value.headers;
    headerSource = headersResult.value.source;
  } else {
    errors.push(toExplorerError(headersResult.reason).message);
  }

  let mempool = { count: 0, bytes: 0, txs: [] };
  if (mempoolResult.status === 'fulfilled') {
    mempool = mempoolResult.value;
  } else {
    errors.push(toExplorerError(mempoolResult.reason).message);
  }

  const blocks = headers
    .slice()
    .sort((a, b) => Number(b.height) - Number(a.height));
  // Genesis is anchored to launch time and would distort recent hashrate and
  // interval estimates, so exclude it when a post-genesis window exists.
  const postGenesis = headers.filter((header) => Number(header.height) > 0);
  const stats = networkStats(postGenesis.length > 1 ? postGenesis : headers);
  if (stats.latestWork !== null && stats.latestWork !== undefined) {
    stats.latestWork = stats.latestWork.toString();
  }
  const mpStats = mempoolStats(mempool);
  const supply = circulatingSupplyGrains(info.height);
  const emitted = emittedSupplyGrains(info.height);

  let chain = null;
  try {
    chain = await getChainVisualization({ headers, mempool, info });
  } catch (error) {
    errors.push(toExplorerError(error).message);
  }

  return {
    info,
    headers,
    blocks,
    headerSource,
    mempool,
    stats,
    mempoolStats: mpStats,
    fees: feeStats(mempool.txs ?? []),
    supply: supply === null ? null : supply.toString(),
    emitted: emitted === null ? null : emitted.toString(),
    annualEmission: ANNUAL_EMISSION_XSL,
    chain,
    config: publicConfig(),
    errors
  };
}

export function getConfigSummary() {
  return publicConfig();
}
