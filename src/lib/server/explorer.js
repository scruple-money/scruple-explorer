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
import { summarizeAddressActivity } from '$lib/address.js';
import { decodeTransactionHex, extractTxHexFromBlockHex } from '$lib/tx-decode.js';
import { hasNodeRpcConfig, isElectrumEnabled, publicConfig } from './config.js';
import {
  electrumBatchSettled,
  electrumCall,
  electrumHealth
} from './electrum.js';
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
      key === 'electrum:health' ||
      key === 'electrum:mempool-meta' ||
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
      key === 'electrum:health' ||
      key === 'electrum:mempool-meta' ||
      key.startsWith('headers:') ||
      key.startsWith('chainviz:') ||
      key.startsWith('tx:') ||
      key.startsWith('address:') ||
      key.startsWith('block:') ||
      key.startsWith('electrum:header:')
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

  const canFetchVerboseBlocks = !isElectrumEnabled() || hasNodeRpcConfig();
  const confirmedBlocks =
    confirmedHeaders.length === 0
      ? []
      : await cached(cacheKey, 10_000, () =>
          mapLimit(confirmedHeaders, 4, async (header) => {
            if (!canFetchVerboseBlocks) {
              return blockMetric(null, header);
            }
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

function normalizeElectrumHeader(header) {
  const bitsHex =
    header?.target_bits_hex ||
    (typeof header?.target_bits === 'number'
      ? `0x${(header.target_bits >>> 0).toString(16).padStart(8, '0')}`
      : String(header?.target_bits ?? ''));
  const work = workFromBits(bitsHex);
  return {
    height: Number(header?.height ?? 0),
    hash: String(header?.hash ?? ''),
    prev_hash: String(header?.prev_hash ?? ''),
    merkle_root: String(header?.merkle_root ?? ''),
    timestamp: Number(header?.timestamp ?? 0),
    target_bits: bitsHex,
    nonce: Number(header?.nonce ?? 0),
    work: workToHex(work),
    raw_header_hex: header?.hex ?? null,
    tx_count: header?.tx_count ?? null,
    bytes: header?.bytes ?? null
  };
}

function histogramTotalBytes(histogram) {
  if (!Array.isArray(histogram) || histogram.length === 0) return 0;
  const last = histogram[histogram.length - 1];
  if (Array.isArray(last) && Number.isFinite(Number(last[1]))) {
    return Math.max(0, Number(last[1]));
  }
  return 0;
}

async function getElectrumFeatures() {
  return cached('electrum:features', 60_000, () => electrumCall('server.features', []));
}

async function getElectrumHealthCached() {
  return cached('electrum:health', 1_500, () => electrumHealth());
}

/**
 * Shared cached fetch of mempool fee histogram, fee estimates, and active DSProofs.
 * Reused by both `getInfo()` and `getMempool()` so live polling does not issue duplicate
 * 5-item Electrum RPC batches every tick.
 */
async function getElectrumMempoolMeta() {
  return cached('electrum:mempool-meta', 2_500, async () => {
    const batch = await electrumBatchSettled([
      { method: 'blockchain.dsproof.list', params: [] },
      { method: 'mempool.get_fee_histogram', params: [] },
      { method: 'blockchain.estimatefee', params: [1] },
      { method: 'blockchain.estimatefee', params: [3] },
      { method: 'blockchain.estimatefee', params: [6] }
    ]);
    const dsproofs =
      batch[0]?.status === 'fulfilled' && Array.isArray(batch[0].value) ? batch[0].value : [];
    const histogram =
      batch[1]?.status === 'fulfilled' && Array.isArray(batch[1].value) ? batch[1].value : [];
    const est1 =
      batch[2]?.status === 'fulfilled' && Number.isFinite(Number(batch[2].value))
        ? Number(batch[2].value)
        : 1;
    const est3 =
      batch[3]?.status === 'fulfilled' && Number.isFinite(Number(batch[3].value))
        ? Number(batch[3].value)
        : 1;
    const est6 =
      batch[4]?.status === 'fulfilled' && Number.isFinite(Number(batch[4].value))
        ? Number(batch[4].value)
        : 1;
    return {
      dsproofs,
      histogram,
      histogramBytes: histogramTotalBytes(histogram),
      feeEstimates: { fast: est1, medium: est3, slow: est6 }
    };
  });
}

async function getElectrumHeader(height) {
  const h = Math.max(0, Math.trunc(Number(height)));
  return cached(`electrum:header:${h}`, 60_000, () =>
    electrumCall('blockchain.block.header', [h])
  );
}

export async function getInfo() {
  return cached('info', 2_000, async () => {
    if (!isElectrumEnabled()) {
      return rpc('info');
    }

    const [health, features, mpMeta, nodeInfo] = await Promise.all([
      getElectrumHealthCached(),
      getElectrumFeatures(),
      getElectrumMempoolMeta(),
      hasNodeRpcConfig() ? rpc('info').catch(() => null) : Promise.resolve(null)
    ]);

    const height = Number(health?.height ?? nodeInfo?.height ?? 0);
    const tipHeader = await getElectrumHeader(height).catch(() => null);
    const { dsproofs, histogramBytes, feeEstimates } = mpMeta;

    const tipBitsHex =
      tipHeader?.target_bits_hex ??
      (typeof tipHeader?.target_bits === 'number'
        ? `0x${(tipHeader.target_bits >>> 0).toString(16).padStart(8, '0')}`
        : null);

    return {
      ...(nodeInfo ?? {}),
      network: features?.network ?? health?.network ?? nodeInfo?.network ?? 'unknown',
      height,
      tip_hash: health?.tip_hash ?? tipHeader?.hash ?? nodeInfo?.tip_hash ?? '',
      genesis_hash: features?.genesis_hash ?? nodeInfo?.genesis_hash ?? '',
      block_reward: Number(
        features?.block_reward ?? nodeInfo?.block_reward ?? Number(BLOCK_REWARD_GRAINS)
      ),
      dust_floor: Number(features?.dust_floor ?? nodeInfo?.dust_floor ?? 5_000),
      coinbase_maturity: Number(features?.coinbase_maturity ?? nodeInfo?.coinbase_maturity ?? 24),
      min_relay_fee_per_byte: Number(features?.min_relay_fee_per_byte ?? 1),
      next_target_bits: nodeInfo?.next_target_bits ?? tipBitsHex,
      mempool_len: Number(health?.mempool_txs ?? nodeInfo?.mempool_len ?? 0),
      mempool_bytes: Number(nodeInfo?.mempool_bytes ?? histogramBytes ?? 0),
      txindex: true,
      dsproof_count: dsproofs.length,
      dsproofs,
      fee_estimates: feeEstimates,
      connected_peers: nodeInfo?.connected_peers ?? null,
      utxo_count: nodeInfo?.utxo_count ?? null,
      pruned_below_height: Number(nodeInfo?.pruned_below_height ?? 0),
      ban_count: Number(nodeInfo?.ban_count ?? 0),
      clock_skew_warnings: Number(nodeInfo?.clock_skew_warnings ?? 0),
      data_source: nodeInfo ? 'scruple-electrum+node-rpc' : 'scruple-electrum',
      electrum: {
        server_version: features?.server_version ?? 'scruple-electrum',
        protocol: features?.protocol_max ?? '1.0',
        status: health?.status ?? 'ok',
        synced: Boolean(health?.synced),
        indexed_height: height,
        node_height: Number(health?.node_height ?? height),
        ws_connections: Number(health?.ws_connections ?? 0),
        dsproof_count: dsproofs.length
      }
    };
  });
}

export async function getMempool() {
  return cached('mempool', 2_500, async () => {
    if (!isElectrumEnabled()) {
      return rpc('mempool');
    }

    const [health, mpMeta, nodeMempool] = await Promise.all([
      getElectrumHealthCached(),
      getElectrumMempoolMeta(),
      hasNodeRpcConfig() ? rpc('mempool').catch(() => null) : Promise.resolve(null)
    ]);

    const { histogram, feeEstimates, dsproofs, histogramBytes } = mpMeta;

    return {
      count: Number(nodeMempool?.count ?? health?.mempool_txs ?? 0),
      bytes: Number(nodeMempool?.bytes ?? histogramBytes ?? 0),
      txs: Array.isArray(nodeMempool?.txs) ? nodeMempool.txs : [],
      tx_list_available: Boolean(nodeMempool),
      fee_histogram: histogram,
      fee_estimates: feeEstimates,
      dsproofs,
      data_source: nodeMempool ? 'scruple-electrum+node-rpc' : 'scruple-electrum'
    };
  });
}

async function getBlockRaw({ height, hash, verbose = false }) {
  const params = {};
  if (height !== undefined && height !== null) params.height = Number(height);
  if (hash) params.hash = String(hash).toLowerCase();
  if (verbose) params.verbose = true;
  const key = `block:${params.height ?? params.hash}:${verbose ? 'verbose' : 'raw'}`;
  return cached(key, 15_000, () => rpc('get_block', params));
}

/**
 * Fetch a contiguous header window.
 * Uses `scruple-electrum` (`blockchain.block.headers`) when configured, enriching
 * optional per-block `tx_count`/`bytes` metadata from local node RPC if available.
 * Otherwise uses the node's native `get_headers` RPC with `get_block` fallback.
 */
export async function getHeadersRange({ fromHeight, count = 100 } = {}) {
  const safeCount = clampCount(count, 100, 1, 2000);
  const params = { count: safeCount };
  if (fromHeight !== undefined && fromHeight !== null) {
    params.from_height = Math.max(0, Math.trunc(Number(fromHeight)));
  }
  const key = `headers:${params.from_height ?? 'tip'}:${safeCount}`;

  if (isElectrumEnabled()) {
    return cached(key, 2_000, async () => {
      const info = await getInfo();
      const tip = Number(info.height);
      const start =
        params.from_height !== undefined
          ? Math.min(Math.max(0, params.from_height), tip)
          : Math.max(0, tip - safeCount + 1);
      const requestCount = Math.min(safeCount, Math.max(0, tip - start + 1));
      if (requestCount <= 0) {
        return {
          tip_height: tip,
          headers: [],
          source: 'electrum:blockchain.block.headers'
        };
      }

      const [electrumRes, nodeHeadersRes] = await Promise.all([
        electrumCall('blockchain.block.headers', [start, requestCount]),
        hasNodeRpcConfig()
          ? rpc('get_headers', { from_height: start, count: requestCount }).catch(() => null)
          : Promise.resolve(null)
      ]);

      const nodeMetaByHeight = new Map();
      if (Array.isArray(nodeHeadersRes?.headers)) {
        for (const nh of nodeHeadersRes.headers) {
          if (nh && Number.isFinite(Number(nh.height))) {
            nodeMetaByHeight.set(Number(nh.height), nh);
          }
        }
      }

      const rawHeaders = Array.isArray(electrumRes?.headers) ? electrumRes.headers : [];
      const headers = rawHeaders.map((h) => {
        const normalized = normalizeElectrumHeader(h);
        const nodeMeta = nodeMetaByHeight.get(normalized.height);
        if (nodeMeta) {
          if (nodeMeta.tx_count !== undefined && nodeMeta.tx_count !== null) {
            normalized.tx_count = Number(nodeMeta.tx_count);
          }
          if (nodeMeta.bytes !== undefined && nodeMeta.bytes !== null) {
            normalized.bytes = Number(nodeMeta.bytes);
          }
        }
        return normalized;
      });

      return {
        tip_height: tip,
        headers,
        source: 'electrum:blockchain.block.headers'
      };
    });
  }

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

/** Resolve a block hash against recent headers from `scruple-electrum` (Electrum-only fallback). */
async function findElectrumHeaderByHash(hash) {
  const info = await getInfo();
  const tip = Number(info.height);
  const count = Math.min(2000, tip + 1);
  if (count <= 0) return null;
  const start = Math.max(0, tip - count + 1);
  const res = await electrumCall('blockchain.block.headers', [start, count]);
  const headers = Array.isArray(res?.headers) ? res.headers : [];
  const match = headers.find((h) => String(h?.hash ?? '').toLowerCase() === hash);
  return match ?? null;
}

function headerOnlyBlockFromElectrum(header) {
  const normalized = normalizeElectrumHeader(header);
  return {
    height: normalized.height,
    hash: normalized.hash,
    prev_hash: normalized.prev_hash,
    merkle_root: normalized.merkle_root,
    timestamp: normalized.timestamp,
    target_bits: normalized.target_bits,
    nonce: normalized.nonce,
    tx_count: normalized.tx_count ?? 0,
    bytes: normalized.bytes ?? 85,
    raw_header_hex: normalized.raw_header_hex,
    txids: [],
    txs: [],
    header_only: true,
    data_source: 'scruple-electrum'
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
  if (isElectrumEnabled()) {
    try {
      info = await getInfo();
      if (params.height !== undefined) {
        const [electrumHeaderRes, nodeBlockRes] = await Promise.allSettled([
          getElectrumHeader(params.height),
          hasNodeRpcConfig()
            ? getBlockRaw({ height: params.height, verbose: true })
            : Promise.resolve(null)
        ]);

        const electrumHeader =
          electrumHeaderRes.status === 'fulfilled' ? electrumHeaderRes.value : null;
        const nodeBlock =
          nodeBlockRes.status === 'fulfilled' ? nodeBlockRes.value : null;

        if (nodeBlock) {
          block = {
            ...nodeBlock,
            raw_header_hex: electrumHeader?.hex ?? null,
            header_only: false,
            data_source: electrumHeader ? 'scruple-electrum+node-rpc' : 'node-rpc'
          };
        } else if (electrumHeader) {
          block = headerOnlyBlockFromElectrum(electrumHeader);
        } else {
          const reason = electrumHeaderRes.status === 'rejected'
            ? electrumHeaderRes.reason
            : nodeBlockRes.status === 'rejected'
              ? nodeBlockRes.reason
              : new ExplorerError(`Block #${params.height} not found.`, 'notfound', 404);
          throw reason;
        }
      } else {
        // Lookup by 64-hex block hash
        if (hasNodeRpcConfig()) {
          const nodeBlock = await getBlockRaw({ hash: params.hash, verbose: true });
          const electrumHeader = await getElectrumHeader(nodeBlock.height).catch(() => null);
          block = {
            ...nodeBlock,
            raw_header_hex: electrumHeader?.hex ?? null,
            header_only: false,
            data_source: electrumHeader ? 'scruple-electrum+node-rpc' : 'node-rpc'
          };
        } else {
          const electrumHeader = await findElectrumHeaderByHash(params.hash);
          if (!electrumHeader) {
            throw new ExplorerError(
              `Block ${params.hash} not found in recent Electrum headers.`,
              'notfound',
              404
            );
          }
          block = headerOnlyBlockFromElectrum(electrumHeader);
        }
      }
    } catch (error) {
      const mapped = toExplorerError(error);
      if (mapped.code === 'notfound' || /not found|pruned/i.test(mapped.message)) {
        throw new ExplorerError(mapped.message, 'notfound', 404);
      }
      throw mapped;
    }
  } else {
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
    const rawHex = block.raw_hex ? extractTxHexFromBlockHex(block.raw_hex, index) : null;
    const tx = normalizeTx(block.txs[index], {
      block_height: height,
      block_hash: block.hash,
      timestamp: block.timestamp,
      confirmations: tip - height + 1,
      status: 'confirmed',
      raw_hex: rawHex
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

/** Fetch a transaction via `scruple-electrum` (with SPV dual-root Merkle proof) or node RPC. */
export async function getTxDetail(txid) {
  const raw = String(txid ?? '').trim().toLowerCase();
  if (!isHex64(raw)) {
    throw new ExplorerError('Transaction ID must be 64 hex characters.', 'badrequest', 400);
  }

  let tx;
  if (isElectrumEnabled()) {
    tx = await cached(`tx:${raw}`, 2_000, async () => {
      const [txRes, merkleRes] = await electrumBatchSettled([
        { method: 'blockchain.transaction.get', params: [raw, true] },
        { method: 'blockchain.transaction.get_merkle', params: [raw] }
      ]);

      if (txRes.status === 'rejected') {
        const mapped = toExplorerError(txRes.reason);
        if (mapped.code === 'notfound' || /not found/i.test(mapped.message)) {
          throw new ExplorerError(`Transaction ${raw} was not found.`, 'notfound', 404);
        }
        throw mapped;
      }

      const rawTx = txRes.value;
      const merkle = merkleRes?.status === 'fulfilled' ? merkleRes.value : null;
      return {
        ...rawTx,
        raw_hex: rawTx?.hex ?? rawTx?.raw_hex ?? null,
        double_spend_detected: Boolean(rawTx?.double_spend_detected),
        merkle,
        summary_only: false,
        lookup: 'electrum',
        data_source: 'scruple-electrum'
      };
    });
  } else {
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
  }

  const normalized = normalizeTx(tx, {
    block_height: tx.block_height ?? null,
    block_hash: tx.block_hash ?? null,
    timestamp: tx.timestamp ?? null,
    confirmations: tx.confirmations ?? 0,
    status: tx.status ?? (tx.block_height == null ? 'mempool' : 'confirmed'),
    raw_hex: tx.raw_hex ?? tx.hex ?? null,
    double_spend_detected: Boolean(tx.double_spend_detected),
    merkle: tx.merkle ?? null
  });

  // Resolve active network (cached) so decoded auth & output entries format network-scoped Bech32m.
  let activeNetwork = null;
  try {
    const info = await getInfo();
    activeNetwork = normalizeNetwork(info?.network);
  } catch {
    activeNetwork = null;
  }

  // Optionally resolve creating transaction IDs (`prev_txid`) for spent inputs via cached block
  // lookups when node RPC is available. This enables direct prev-tx links and exact sighash computation.
  let enrichedInputs = normalized.inputs;
  if (
    !normalized.is_coinbase &&
    normalized.inputs.length > 0 &&
    hasNodeRpcConfig()
  ) {
    const uniqueHeights = [
      ...new Set(
        normalized.inputs
          .map((inp) => inp?.height)
          .filter((h) => h !== null && h !== undefined && Number.isFinite(Number(h)))
          .map((h) => Number(h))
      )
    ];
    if (uniqueHeights.length > 0 && uniqueHeights.length <= 16) {
      const txidsByHeight = new Map();
      await mapLimit(uniqueHeights, 4, async (h) => {
        try {
          const blk = await getBlockRaw({ height: h, verbose: false });
          if (Array.isArray(blk?.txids)) {
            txidsByHeight.set(h, blk.txids);
          }
        } catch {
          // Pruned block or transient RPC error — leave prev_txid null.
        }
      });
      enrichedInputs = normalized.inputs.map((inp) => {
        const txids = txidsByHeight.get(Number(inp?.height));
        const txIdx = Number(inp?.tx_index);
        const prevTxid =
          Array.isArray(txids) && Number.isInteger(txIdx) && txIdx >= 0 && txIdx < txids.length
            ? txids[txIdx]
            : null;
        return prevTxid ? { ...inp, prev_txid: prevTxid } : inp;
      });
    }
  }

  // Decode canonical wire structure, spending conditions, SQIsign keys & signatures, and sighash.
  const decodedTx = normalized.raw_hex
    ? decodeTransactionHex(normalized.raw_hex, {
        network: activeNetwork,
        resolvedInputs: enrichedInputs,
        expectedTxid: normalized.txid,
        expectedWtxid: normalized.wtxid
      })
    : null;

  const finalInputs = enrichedInputs.map((inp, idx) => {
    const wireInput = decodedTx?.inputs?.[idx] ?? null;
    return {
      ...inp,
      auth_index: wireInput?.authIndex ?? null,
      spending_condition: wireInput?.spendingCondition ?? null,
      wire_bytes: wireInput?.wireBytes ?? null
    };
  });

  const finalOutputs = normalized.outputs.map((out, idx) => {
    const wireOutput = decodedTx?.outputs?.[idx] ?? null;
    return {
      ...out,
      spending_condition: wireOutput?.spendingCondition ?? null,
      wire_bytes: wireOutput?.wireBytes ?? null
    };
  });

  const inputTotal = normalized.input_total;
  const outputTotal = normalized.output_total;
  return {
    tx: {
      ...normalized,
      wtxid: normalized.wtxid ?? decodedTx?.wtxid ?? null,
      inputs: finalInputs,
      outputs: finalOutputs,
      summary_only: Boolean(tx.summary_only),
      lookup: tx.lookup ?? 'get_tx',
      data_source: tx.data_source ?? 'node-rpc'
    },
    decodedTx,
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
  let activeTip = null;
  try {
    const info = await getInfo();
    activeNetwork = normalizeNetwork(info?.network);
    if (Number.isFinite(Number(info?.height))) {
      activeTip = Number(info.height);
    }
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
    if (isElectrumEnabled()) {
      const [balanceRes, utxosRes, historyRes, mempoolRes] = await electrumBatchSettled([
        { method: 'blockchain.address.get_balance', params: [parsed.hash] },
        { method: 'blockchain.address.listunspent', params: [parsed.hash] },
        { method: 'blockchain.address.get_history', params: [parsed.hash, 0, 200] },
        { method: 'blockchain.address.get_mempool', params: [parsed.hash] }
      ]);

      if (balanceRes.status === 'rejected') throw toExplorerError(balanceRes.reason);
      if (utxosRes.status === 'rejected') throw toExplorerError(utxosRes.reason);
      if (historyRes.status === 'rejected') throw toExplorerError(historyRes.reason);

      const balance = balanceRes.value ?? {};
      const rawUtxos = Array.isArray(utxosRes.value) ? utxosRes.value : [];
      const historyPage = historyRes.value ?? { items: [], total: 0, has_more: false };
      const rawHistoryItems = Array.isArray(historyPage.items) ? historyPage.items : [];
      const mempoolItems =
        mempoolRes?.status === 'fulfilled' && Array.isArray(mempoolRes.value)
          ? mempoolRes.value
          : [];

      const mempoolByTxid = new Map();
      for (const mp of mempoolItems) {
        if (mp?.tx_hash) mempoolByTxid.set(mp.tx_hash, mp);
      }

      // For any unconfirmed mempool txs touching this address, fetch verbose details in a single
      // batch so pending outputs and spending_txid annotations on UTXOs are exact.
      const pendingTxDetails = new Map();
      if (mempoolItems.length > 0) {
        const mpBatch = await electrumBatchSettled(
          mempoolItems.slice(0, 25).map((mp) => ({
            method: 'blockchain.transaction.get',
            params: [mp.tx_hash, true]
          }))
        );
        for (let i = 0; i < mpBatch.length; i += 1) {
          if (mpBatch[i]?.status === 'fulfilled' && mpBatch[i].value?.txid) {
            pendingTxDetails.set(mpBatch[i].value.txid, mpBatch[i].value);
          }
        }
      }

      const utxos = rawUtxos.map((entry) => ({
        outpoint: {
          height: Number(entry.height),
          tx_index: Number(entry.tx_index),
          out_index: Number(entry.out_index)
        },
        txid: String(entry.tx_hash ?? ''),
        amount: Number(entry.value ?? 0),
        addr_version: Number(entry.addr_version ?? parsed.version),
        addr_hash: parsed.hash,
        coinbase: Boolean(entry.is_coinbase),
        mature: Boolean(entry.mature),
        spent_in_mempool: Boolean(entry.spent_in_mempool)
      }));

      const history = rawHistoryItems.map((item) => {
        const isPending = Number(item.height) < 0;
        const height = isPending ? null : Number(item.height);
        const confirmations =
          !isPending && activeTip !== null && activeTip >= height ? activeTip - height + 1 : isPending ? 0 : 1;
        const mpMeta = isPending ? mempoolByTxid.get(item.tx_hash) : null;
        const mpDetail = isPending ? pendingTxDetails.get(item.tx_hash) : null;

        /** @type {Record<string, any>} */
        const entry = {
          txid: String(item.tx_hash ?? ''),
          block_height: height,
          tx_index: item.tx_index ?? null,
          timestamp: item.timestamp ?? null,
          confirmations,
          fee: item.fee ?? mpMeta?.fee ?? null,
          bytes: mpMeta?.bytes ?? mpDetail?.bytes ?? null,
          fee_per_byte: mpMeta?.fee_per_byte ?? mpDetail?.fee_per_byte ?? null,
          double_spend_detected: Boolean(
            mpMeta?.double_spend_detected || mpDetail?.double_spend_detected
          ),
          coinbase: Boolean(item.is_coinbase),
          amount: Number(item.net_delta ?? 0)
        };

        if (mpDetail) {
          entry.wallet_inputs = (mpDetail.inputs ?? [])
            .filter((inp) => String(inp?.addr_hash ?? '').toLowerCase() === parsed.hash)
            .map((inp) => ({
              addr_hash: parsed.hash,
              amount: inp.amount,
              outpoint: {
                height: inp.height,
                tx_index: inp.tx_index,
                out_index: inp.out_index
              }
            }));
          entry.wallet_outputs = (mpDetail.outputs ?? [])
            .filter((out) => String(out?.addr_hash ?? '').toLowerCase() === parsed.hash)
            .map((out) => ({
              addr_hash: parsed.hash,
              amount: out.amount,
              out_index: out.index
            }));
          entry.external_outputs = (mpDetail.outputs ?? [])
            .filter((out) => String(out?.addr_hash ?? '').toLowerCase() !== parsed.hash)
            .map((out) => ({
              addr_hash: out.addr_hash,
              amount: out.amount,
              out_index: out.index
            }));
        }

        return entry;
      });

      const summary = summarizeAddressActivity({ utxos, history });

      // Use authoritative balance figures returned directly by `blockchain.address.get_balance`.
      const confirmedMature = BigInt(balance.confirmed_mature ?? summary.balance ?? 0);
      const confirmedImmature = BigInt(balance.confirmed_immature ?? summary.immature ?? 0);
      const confirmedTotal = BigInt(
        balance.confirmed ?? confirmedMature + confirmedImmature
      );
      const unconfirmedDelta = BigInt(balance.unconfirmed ?? summary.pendingBalance ?? 0);
      const rawProjected = confirmedTotal + unconfirmedDelta;
      const projected = rawProjected < 0n ? 0n : rawProjected;

      return {
        address: parsed.address,
        format: parsed.format,
        network: effectiveNetwork,
        bech32m,
        legacy,
        prefix: parsed.prefix,
        version: parsed.version,
        hash: parsed.hash,
        ...summary,
        balance: confirmedMature.toString(),
        immature: confirmedImmature.toString(),
        totalBalance: confirmedTotal.toString(),
        pendingBalance: unconfirmedDelta.toString(),
        projectedBalance: projected.toString(),
        txCount: Number(historyPage.total ?? summary.txCount),
        historyHasMore: Boolean(historyPage.has_more),
        doubleSpendDetected: mempoolItems.some((m) => Boolean(m?.double_spend_detected)),
        historyUnavailable: false,
        dataSource: 'scruple-electrum',
        config: publicConfig()
      };
    }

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

    const summary = summarizeAddressActivity({ utxos, history });

    return {
      address: parsed.address,
      format: parsed.format,
      network: effectiveNetwork,
      bech32m,
      legacy,
      prefix: parsed.prefix,
      version: parsed.version,
      hash: parsed.hash,
      ...summary,
      historyUnavailable,
      dataSource: 'node-rpc',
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
    if (!isElectrumEnabled() || hasNodeRpcConfig()) {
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
        if (!/not found/i.test(mapped.message) && mapped.code !== 'config') throw mapped;
        // Not a block hash; try the transaction lookup below.
      }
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
      // Fall through to Electrum recent header scan or friendly message.
    }
    if (isElectrumEnabled() && !hasNodeRpcConfig()) {
      try {
        const header = await findElectrumHeaderByHash(hash);
        if (header) {
          return {
            type: 'block',
            href: `/block/${header.height}`,
            label: `Block #${header.height}`,
            message: `Block ${header.height}`
          };
        }
      } catch {
        // Ignore header scan error and fall through.
      }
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
    feeEstimates: mempool.fee_estimates ?? info.fee_estimates ?? null,
    dsproofs: mempool.dsproofs ?? info.dsproofs ?? [],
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
