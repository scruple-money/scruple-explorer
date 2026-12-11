import {
  buildChainSeries,
  buildMiningAnalytics,
  buildNodeHistorySeries,
  buildRichList,
  normalizeRange,
  summarizeNodes
} from '$lib/analytics.js';
import {
  asBigInt,
  BLOCK_REWARD_GRAINS,
  feeStats,
  networkStats,
  parseAddress,
  percentile
} from '$lib/format.js';
import {
  getAnalyticsConfig,
  hasNodeRpcConfig,
  isElectrumEnabled,
  publicConfig
} from './config.js';
import { getHeadersRange, getInfo, getMempool, toExplorerError } from './explorer.js';
import { geolocateIps } from './geo.js';
import { crawlNetwork } from './p2p.js';
import { isUnknownMethod, rpc } from './rpc.js';
import { readStoreJson, writeStoreJson } from './store.js';

const REORG_WINDOW = 12;
const RICH_LIST_UNDO_WINDOW = 24;
const RICH_LIST_CHUNK = 16;
const RICH_LIST_MAX_BLOCKS_PER_SYNC = 480;
const RICH_LIST_BUDGET_MS = 2_000;
const HEADERS_CHUNK = 2_000;
const VERBOSE_BATCH_PER_SYNC = 120;
const MAX_SNAPSHOTS = 10_000;
const MIN_SNAPSHOT_GAP_SECS = 240; // 4 minutes
const MIN_FORCE_CRAWL_MS = 30_000; // Protect P2P/GeoIP from rapid refresh spam

/** @type {Map<string, any>} */
const chainStates = new Map();
let backgroundTimer = null;

function chainKey(info) {
  const net = String(info?.network ?? 'unknown').toLowerCase();
  const gen = String(info?.genesis_hash ?? '00000000').slice(0, 8).toLowerCase();
  return `${net}-${gen}`;
}

/**
 * Deduplicate concurrent executions of an async task stored at `state[field]`.
 *
 * Uses `Promise.resolve().then(...)` so `.finally(...)` cleanup can never run
 * synchronously before `state[field]` is assigned (which would otherwise leave a
 * settled Promise permanently stuck in `state[field]` on synchronous early returns).
 */
function runSingleFlight(state, field, fn) {
  if (state[field]) return state[field];
  const job = Promise.resolve()
    .then(fn)
    .finally(() => {
      if (state[field] === job) {
        state[field] = null;
      }
    });
  state[field] = job;
  return job;
}

async function getChainState(info) {
  const key = chainKey(info);
  let state = chainStates.get(key);
  if (state) {
    if (state.loadPromise) await state.loadPromise;
    return state;
  }

  state = {
    key,
    loaded: false,
    loadPromise: null,
    /** @type {Map<number, any>} */
    blocks: new Map(),
    /** @type {any[]} */
    snapshots: [],
    /** @type {any} */
    lastCrawl: null,
    lastCrawlMs: 0,
    lastSyncMs: 0,
    lastSyncedTip: -1,
    lastSyncedHash: null,
    syncInFlight: null,
    richListInFlight: null,
    richListTimer: null,
    crawlInFlight: null,
    blocksDirty: false,
    richList: {
      syncedHeight: 0,
      syncedHash: null,
      pruned: false,
      prunedBelowHeight: 0,
      verboseUnsupported: false,
      /** @type {Map<string, { v: number, h: string, a: string, bh: number, cb: number }>} */
      utxos: new Map(),
      /** @type {Map<number, { h: number, ts: number, addr: string, a: string, fee: string, outCount: number }>} */
      coinbases: new Map(),
      /** @type {any[]} */
      spends: [],
      /** @type {Map<string, string>} */
      poolPayoutOutpoints: new Map(),
      /** @type {Array<{ height: number, hash: string|null, added: string[], spent: Array<[string, any]>, spendsAdded: number, payoutOpsAdded: string[], payoutOpsRemoved: Array<[string, string]> }>} */
      undo: [],
      dirty: false
    },
    richListCache: null,
    miningCache: new Map()
  };
  chainStates.set(key, state);

  state.loadPromise = (async () => {
    try {
      const [savedBlocks, savedSnapshots, savedCrawl, savedUtxos] = await Promise.all([
        readStoreJson(`${key}-blocks`, null),
        readStoreJson(`${key}-snapshots`, null),
        readStoreJson(`${key}-nodes`, null),
        readStoreJson(`${key}-utxos`, null)
      ]);

      if (Array.isArray(savedBlocks)) {
        for (const b of savedBlocks) {
          if (b && Number.isFinite(Number(b.height))) {
            state.blocks.set(Number(b.height), b);
          }
        }
      }
      if (Array.isArray(savedSnapshots)) {
        state.snapshots = savedSnapshots.filter((s) => s && Number.isFinite(Number(s.ts)));
      }
      if (savedCrawl && typeof savedCrawl === 'object' && Array.isArray(savedCrawl.nodes)) {
        state.lastCrawl = savedCrawl;
      }
      if (
        savedUtxos &&
        typeof savedUtxos === 'object' &&
        savedUtxos.version === 2 &&
        Array.isArray(savedUtxos.utxos) &&
        savedUtxos.mining &&
        Array.isArray(savedUtxos.mining.coinbases) &&
        Array.isArray(savedUtxos.mining.spends)
      ) {
        state.richList.syncedHeight = Math.max(0, Number(savedUtxos.syncedHeight) || 0);
        state.richList.syncedHash =
          typeof savedUtxos.syncedHash === 'string' ? savedUtxos.syncedHash : null;
        for (const row of savedUtxos.utxos) {
          if (Array.isArray(row) && row.length >= 5) {
            const [opKey, v, h, a, bh, cb] = row;
            if (typeof opKey === 'string' && typeof h === 'string' && typeof a === 'string') {
              state.richList.utxos.set(opKey, {
                v: Number(v),
                h,
                a,
                bh: Number(bh) || 0,
                cb: Number(cb) ? 1 : 0
              });
            }
          }
        }
        for (const cb of savedUtxos.mining.coinbases) {
          if (cb && Number.isFinite(Number(cb.h))) {
            state.richList.coinbases.set(Number(cb.h), cb);
          }
        }
        state.richList.spends = savedUtxos.mining.spends;
        if (Array.isArray(savedUtxos.mining.poolPayoutOutpoints)) {
          for (const pair of savedUtxos.mining.poolPayoutOutpoints) {
            if (Array.isArray(pair) && pair.length >= 2) {
              state.richList.poolPayoutOutpoints.set(String(pair[0]), String(pair[1]));
            }
          }
        }
        if (Array.isArray(savedUtxos.undo)) {
          state.richList.undo = savedUtxos.undo.slice(-RICH_LIST_UNDO_WINDOW);
        }
      }
    } finally {
      state.loaded = true;
      state.loadPromise = null;
    }
  })();

  await state.loadPromise;
  return state;
}

async function persistBlocks(state) {
  if (!state.blocksDirty) return;
  state.blocksDirty = false;
  const ordered = Array.from(state.blocks.values()).sort((a, b) => a.height - b.height);
  await writeStoreJson(`${state.key}-blocks`, ordered);
}

async function persistSnapshots(state) {
  if (state.snapshots.length > MAX_SNAPSHOTS) {
    state.snapshots = state.snapshots.slice(-MAX_SNAPSHOTS);
  }
  await writeStoreJson(`${state.key}-snapshots`, state.snapshots);
}

async function persistRichList(state) {
  const rl = state.richList;
  if (!rl.dirty) return;
  rl.dirty = false;
  await writeStoreJson(`${state.key}-utxos`, {
    version: 2,
    syncedHeight: rl.syncedHeight,
    syncedHash: rl.syncedHash,
    utxos: Array.from(rl.utxos.entries(), ([opKey, u]) => [opKey, u.v, u.h, u.a, u.bh, u.cb ? 1 : 0]),
    mining: {
      coinbases: Array.from(rl.coinbases.values()).sort((a, b) => a.h - b.h),
      spends: rl.spends,
      poolPayoutOutpoints: Array.from(rl.poolPayoutOutpoints.entries())
    },
    undo: rl.undo.slice(-RICH_LIST_UNDO_WINDOW)
  });
}

function invalidateLedgerCaches(state) {
  state.richListCache = null;
  state.miningCache.clear();
}

function resetRichList(state) {
  const rl = state.richList;
  rl.utxos.clear();
  rl.coinbases.clear();
  rl.spends = [];
  rl.poolPayoutOutpoints.clear();
  rl.undo = [];
  rl.syncedHeight = 0;
  rl.syncedHash = null;
  rl.dirty = true;
  invalidateLedgerCaches(state);
}

function applyBlockToRichList(state, height, block) {
  const rl = state.richList;
  const txs = Array.isArray(block?.txs) ? block.txs : [];
  const blockTs = Number(block?.timestamp ?? state.blocks.get(height)?.timestamp ?? 0);
  /** @type {Set<string>} */
  const addedInBlock = new Set();
  /** @type {Array<[string, { v: number, h: string, a: string, bh: number, cb: number }]>} */
  const spentPrior = [];
  let spendsAdded = 0;
  /** @type {string[]} */
  const payoutOpsAdded = [];
  /** @type {Array<[string, string]>} */
  const payoutOpsRemoved = [];

  for (let txIndex = 0; txIndex < txs.length; txIndex += 1) {
    const tx = txs[txIndex];
    if (!tx) continue;
    const isCoinbase = Boolean(tx.is_coinbase) || txIndex === 0;

    /** @type {Set<string>} */
    const inputAddrSet = new Set();
    /** @type {number[]} */
    const cbHeights = [];
    let cbInputCount = 0;
    let nonCbInputCount = 0;
    /** @type {Set<string>} */
    const changeFromTxids = new Set();
    /** @type {string[]} */
    const changeOutpoints = [];

    if (!isCoinbase && Array.isArray(tx.inputs)) {
      for (const inp of tx.inputs) {
        if (
          inp &&
          inp.height !== null &&
          inp.height !== undefined &&
          inp.tx_index !== null &&
          inp.tx_index !== undefined &&
          inp.out_index !== null &&
          inp.out_index !== undefined
        ) {
          const opKey = `${inp.height}:${inp.tx_index}:${inp.out_index}`;
          const prev = rl.utxos.get(opKey);

          let inAddrKey = null;
          if (prev) {
            inAddrKey = `${prev.v}:${prev.h}`;
          } else {
            let iv = Number(inp.addr_version);
            let ih = typeof inp.addr_hash === 'string' ? inp.addr_hash.toLowerCase() : '';
            if ((!ih || (iv !== 1 && iv !== 2)) && typeof inp.address === 'string') {
              const parsed = parseAddress(inp.address);
              if (parsed) {
                iv = parsed.version;
                ih = parsed.hash;
              }
            }
            if ((iv === 1 || iv === 2) && ih) inAddrKey = `${iv}:${ih}`;
          }
          if (inAddrKey) inputAddrSet.add(inAddrKey);

          const isCbInput = Number(inp.tx_index) === 0 || Boolean(prev?.cb);
          if (isCbInput) {
            cbInputCount += 1;
            cbHeights.push(Number(inp.height));
          } else {
            nonCbInputCount += 1;
          }

          const fromPayoutTxid = rl.poolPayoutOutpoints.get(opKey);
          if (fromPayoutTxid) {
            changeFromTxids.add(fromPayoutTxid);
            changeOutpoints.push(opKey);
            payoutOpsRemoved.push([opKey, fromPayoutTxid]);
            rl.poolPayoutOutpoints.delete(opKey);
          }

          if (addedInBlock.has(opKey)) {
            addedInBlock.delete(opKey);
            rl.utxos.delete(opKey);
          } else if (prev) {
            spentPrior.push([opKey, prev]);
            rl.utxos.delete(opKey);
          }
        }
      }
    }

    /** @type {Array<{ idx: number, v: number, h: string, a: string, self: boolean }>} */
    const parsedOutputs = [];
    let totalOutGrains = 0n;
    const distinctExtAddrs = new Set();
    const distinctCbAddrs = new Set();

    if (Array.isArray(tx.outputs)) {
      for (let i = 0; i < tx.outputs.length; i += 1) {
        const out = tx.outputs[i];
        if (!out) continue;
        const outIndex = out.index !== undefined && out.index !== null ? Number(out.index) : i;
        let version = Number(out.addr_version);
        let hash = typeof out.addr_hash === 'string' ? out.addr_hash.toLowerCase() : '';
        if ((!hash || (version !== 1 && version !== 2)) && typeof out.address === 'string') {
          const parsed = parseAddress(out.address);
          if (parsed) {
            version = parsed.version;
            hash = parsed.hash;
          }
        }
        const amount = asBigInt(out.amount);
        if ((version === 1 || version === 2) && hash && amount !== null && amount > 0n) {
          const opKey = `${height}:${txIndex}:${outIndex}`;
          const addrKey = `${version}:${hash}`;
          rl.utxos.set(opKey, {
            v: version,
            h: hash,
            a: amount.toString(),
            bh: height,
            cb: isCoinbase ? 1 : 0
          });
          addedInBlock.add(opKey);
          totalOutGrains += amount;
          const isSelf = inputAddrSet.has(addrKey);
          if (isCoinbase) distinctCbAddrs.add(addrKey);
          else if (!isSelf) distinctExtAddrs.add(addrKey);
          parsedOutputs.push({
            idx: outIndex,
            v: version,
            h: hash,
            a: amount.toString(),
            self: isSelf
          });
        }
      }
    }

    if (isCoinbase) {
      const primaryOut = parsedOutputs[0];
      if (primaryOut) {
        const feeGrains = totalOutGrains > BLOCK_REWARD_GRAINS ? totalOutGrains - BLOCK_REWARD_GRAINS : 0n;
        rl.coinbases.set(height, {
          h: height,
          ts: blockTs,
          addr: `${primaryOut.v}:${primaryOut.h}`,
          a: totalOutGrains.toString(),
          fee: feeGrains.toString(),
          outCount: distinctCbAddrs.size
        });
      }
    } else if (cbInputCount > 0) {
      const isPoolPayout = distinctExtAddrs.size >= 3;
      const feeGrains = asBigInt(tx.fee) ?? 0n;
      const spendRecord = {
        bh: height,
        txIndex,
        ts: blockTs,
        txid: String(tx.txid ?? ''),
        cbHeights,
        cbCount: cbInputCount,
        nonCbCount: nonCbInputCount,
        inAddrs: Array.from(inputAddrSet),
        outCount: parsedOutputs.length,
        extOutCount: distinctExtAddrs.size,
        totalOut: totalOutGrains.toString(),
        fee: feeGrains.toString(),
        bytes: Math.max(0, Number(tx.bytes) || 0),
        isPoolPayout
      };
      if (isPoolPayout) {
        spendRecord.outputs = parsedOutputs;
        if (changeFromTxids.size > 0) {
          spendRecord.changeFromTxids = Array.from(changeFromTxids);
          spendRecord.changeOutpoints = changeOutpoints;
        }
        // Track outputs of this pool payout so if any output is later co-spent with a coinbase
        // (pool change carry-over), we link the payouts cleanly.
        for (const out of parsedOutputs) {
          const opKey = `${height}:${txIndex}:${out.idx}`;
          rl.poolPayoutOutpoints.set(opKey, spendRecord.txid);
          payoutOpsAdded.push(opKey);
        }
      }
      rl.spends.push(spendRecord);
      spendsAdded += 1;
    }
  }

  const blockHash =
    typeof block?.hash === 'string' && block.hash
      ? block.hash
      : (state.blocks.get(height)?.hash ?? null);

  rl.undo.push({
    height,
    hash: blockHash,
    added: Array.from(addedInBlock),
    spent: spentPrior,
    spendsAdded,
    payoutOpsAdded,
    payoutOpsRemoved
  });
  if (rl.undo.length > RICH_LIST_UNDO_WINDOW) {
    rl.undo.splice(0, rl.undo.length - RICH_LIST_UNDO_WINDOW);
  }
  rl.syncedHeight = height;
  rl.syncedHash = blockHash;
  rl.dirty = true;
  invalidateLedgerCaches(state);
}

function unwindRichListForReorg(state, tip) {
  const rl = state.richList;
  if (rl.syncedHeight <= 0) return;

  const needsUnwind = () => {
    if (rl.syncedHeight <= 0) return false;
    if (rl.syncedHeight > tip) return true;
    const expectedHash = state.blocks.get(rl.syncedHeight)?.hash ?? null;
    return Boolean(expectedHash && rl.syncedHash && expectedHash !== rl.syncedHash);
  };

  while (needsUnwind()) {
    const lastUndo = rl.undo[rl.undo.length - 1];
    if (!lastUndo || lastUndo.height !== rl.syncedHeight) {
      // Deeper reorg than undo history: rebuild cleanly from block 1.
      resetRichList(state);
      return;
    }
    rl.undo.pop();
    for (const opKey of lastUndo.added) {
      rl.utxos.delete(opKey);
    }
    for (const [opKey, prev] of lastUndo.spent) {
      rl.utxos.set(opKey, prev);
    }
    rl.coinbases.delete(lastUndo.height);
    if (lastUndo.spendsAdded > 0) {
      rl.spends.splice(Math.max(0, rl.spends.length - lastUndo.spendsAdded), lastUndo.spendsAdded);
    }
    for (const opKey of lastUndo.payoutOpsAdded ?? []) {
      rl.poolPayoutOutpoints.delete(opKey);
    }
    for (const [opKey, txid] of lastUndo.payoutOpsRemoved ?? []) {
      rl.poolPayoutOutpoints.set(opKey, txid);
    }
    rl.syncedHeight -= 1;
    const prevUndo = rl.undo[rl.undo.length - 1];
    rl.syncedHash =
      rl.syncedHeight === 0
        ? null
        : (prevUndo?.hash ?? state.blocks.get(rl.syncedHeight)?.hash ?? null);
    rl.dirty = true;
    invalidateLedgerCaches(state);
  }
}

function scheduleRichListCatchup(state, delayMs = 150) {
  if (state.richListTimer) return;
  state.richListTimer = setTimeout(async () => {
    state.richListTimer = null;
    try {
      const info = await getInfo();
      await syncChainIndex(state, info);
      await syncRichList(state, info);
    } catch {
      // Ignore transient errors; next request or background tick will retry.
    }
  }, delayMs);
  if (typeof state.richListTimer.unref === 'function') {
    state.richListTimer.unref();
  }
}

/**
 * Incrementally replay confirmed post-genesis blocks (`1..tip`) via `get_block(verbose: true)`
 * to maintain an exact explorer-side UTXO index for the Rich List.
 */
async function syncRichList(state, info) {
  const tip = Math.max(0, Number(info?.height ?? 0));
  const prunedBelow = Math.max(0, Number(info?.pruned_below_height ?? 0));
  const rl = state.richList;

  return runSingleFlight(state, 'richListInFlight', async () => {
    if (isElectrumEnabled() && !hasNodeRpcConfig()) {
      rl.verboseUnsupported = true;
      invalidateLedgerCaches(state);
      return;
    }

    unwindRichListForReorg(state, tip);

    if (rl.syncedHeight >= tip) {
      rl.pruned = false;
      rl.prunedBelowHeight = prunedBelow;
      if (rl.dirty) await persistRichList(state);
      return;
    }

    if (prunedBelow > 1 && rl.syncedHeight + 1 < prunedBelow) {
      rl.pruned = true;
      rl.prunedBelowHeight = prunedBelow;
      invalidateLedgerCaches(state);
      return;
    }

    rl.pruned = false;
    rl.prunedBelowHeight = prunedBelow;
    rl.verboseUnsupported = false;

    const startedAt = Date.now();
    let processed = 0;

    while (
      rl.syncedHeight < tip &&
      processed < RICH_LIST_MAX_BLOCKS_PER_SYNC &&
      Date.now() - startedAt < RICH_LIST_BUDGET_MS
    ) {
      const start = rl.syncedHeight + 1;
      const remaining = Math.min(
        RICH_LIST_CHUNK,
        tip - start + 1,
        RICH_LIST_MAX_BLOCKS_PER_SYNC - processed
      );
      const heights = Array.from({ length: remaining }, (_, i) => start + i);

      const results = await mapLimit(heights, 8, async (height) => {
        try {
          const block = await rpc('get_block', { height, verbose: true });
          return { height, block, error: null };
        } catch (error) {
          return { height, block: null, error };
        }
      });

      let stopped = false;
      for (const item of results) {
        if (item.error) {
          if (/pruned/i.test(item.error?.message ?? '')) {
            rl.pruned = true;
            rl.prunedBelowHeight = Math.max(rl.prunedBelowHeight, item.height + 1);
            invalidateLedgerCaches(state);
          }
          stopped = true;
          break;
        }
        if (!item.block || !Array.isArray(item.block.txs)) {
          rl.verboseUnsupported = true;
          invalidateLedgerCaches(state);
          stopped = true;
          break;
        }

        // Opportunistically enrich the chain analytics block record if not yet decoded.
        const existingBlock = state.blocks.get(item.height);
        if (existingBlock && !existingBlock.decoded) {
          const updated = enrichBlockFromVerbose(existingBlock, item.block);
          if (updated !== existingBlock) {
            state.blocks.set(item.height, updated);
            state.blocksDirty = true;
          }
        }

        applyBlockToRichList(state, item.height, item.block);
        processed += 1;
      }

      if (stopped) break;
    }

    await Promise.all([persistRichList(state), persistBlocks(state)]);

    if (rl.syncedHeight < tip && !rl.pruned && !rl.verboseUnsupported) {
      scheduleRichListCatchup(state, processed > 0 ? 150 : 5_000);
    }
  });
}

function getCachedRichList(state, info) {
  const rl = state.richList;
  const tip = Math.max(0, Number(info?.height ?? 0));
  const network = String(info?.network ?? '').toLowerCase() || null;
  const cache = state.richListCache;
  if (
    cache &&
    cache.syncedHeight === rl.syncedHeight &&
    cache.syncedHash === rl.syncedHash &&
    cache.tipHeight === tip &&
    cache.network === network &&
    cache.pruned === rl.pruned &&
    cache.verboseUnsupported === rl.verboseUnsupported
  ) {
    return cache.result;
  }
  const result = buildRichList(rl.utxos.values(), {
    network,
    tipHeight: tip,
    syncedHeight: rl.syncedHeight,
    pruned: rl.pruned,
    prunedBelowHeight: rl.prunedBelowHeight,
    verboseUnsupported: rl.verboseUnsupported,
    limit: 100
  });
  state.richListCache = {
    syncedHeight: rl.syncedHeight,
    syncedHash: rl.syncedHash,
    tipHeight: tip,
    network,
    pruned: rl.pruned,
    verboseUnsupported: rl.verboseUnsupported,
    result
  };
  return result;
}

function getCachedMiningAnalytics(state, info, range, latestHashrate) {
  const rl = state.richList;
  const tip = Math.max(0, Number(info?.height ?? 0));
  const network = String(info?.network ?? '').toLowerCase() || null;
  const maturity = Math.max(1, Number(info?.coinbase_maturity) || 24);
  const roundedRate =
    latestHashrate !== null && Number.isFinite(Number(latestHashrate))
      ? Math.round(Number(latestHashrate))
      : null;
  const cacheKey = `${range}:${rl.syncedHeight}:${rl.syncedHash}:${tip}:${network}:${rl.pruned}:${rl.verboseUnsupported}:${roundedRate}`;
  const hit = state.miningCache.get(cacheKey);
  if (hit) return hit;

  const result = buildMiningAnalytics(
    {
      coinbases: Array.from(rl.coinbases.values()),
      spends: rl.spends,
      utxos: rl.utxos.values()
    },
    {
      network,
      range,
      tipHeight: tip,
      syncedHeight: rl.syncedHeight,
      coinbaseMaturity: maturity,
      latestHashrate,
      pruned: rl.pruned,
      prunedBelowHeight: rl.prunedBelowHeight,
      verboseUnsupported: rl.verboseUnsupported,
      entityLimit: 40,
      payoutLimit: 30
    }
  );
  if (state.miningCache.size > 12) state.miningCache.clear();
  state.miningCache.set(cacheKey, result);
  return result;
}

function summarizeHeader(header) {
  const hasTxCount = header.tx_count !== null && header.tx_count !== undefined;
  const txCount = hasTxCount ? Math.max(0, Number(header.tx_count) || 0) : 0;
  const coinbaseOnly = !hasTxCount || txCount <= 1;
  return {
    height: Number(header.height),
    hash: String(header.hash ?? ''),
    prev_hash: String(header.prev_hash ?? ''),
    timestamp: Number(header.timestamp),
    target_bits: String(header.target_bits ?? ''),
    work: header.work ?? null,
    tx_count: txCount,
    bytes: Math.max(0, Number(header.bytes) || 0),
    // A block with <= 1 tx has only the coinbase transaction, so its fee metrics are
    // deterministically zero without needing a verbose `get_block` RPC call.
    decoded: coinbaseOnly,
    pruned: false,
    non_coinbase_txs: coinbaseOnly ? 0 : Math.max(0, txCount - 1),
    non_coinbase_bytes: 0,
    total_fees: 0,
    avg_fee_rate: 0,
    median_fee_rate: 0,
    max_fee_rate: 0
  };
}

function enrichBlockFromVerbose(entry, block) {
  const txs = Array.isArray(block?.txs) ? block.txs : [];
  if (txs.length === 0) return entry;

  const nonCoinbase = txs.filter((tx) => !tx.is_coinbase);
  let totalFees = 0;
  let totalBytes = 0;
  const rates = [];

  for (const tx of nonCoinbase) {
    const fee = Math.max(0, Number(tx.fee) || 0);
    const bytes = Math.max(0, Number(tx.bytes) || 0);
    totalFees += fee;
    totalBytes += bytes;
    const rate = Number.isFinite(Number(tx.fee_per_byte))
      ? Number(tx.fee_per_byte)
      : bytes > 0
        ? fee / bytes
        : 0;
    if (Number.isFinite(rate) && rate >= 0) rates.push(rate);
  }

  rates.sort((a, b) => a - b);
  return {
    ...entry,
    decoded: true,
    pruned: false,
    non_coinbase_txs: nonCoinbase.length,
    non_coinbase_bytes: totalBytes,
    total_fees: totalFees,
    avg_fee_rate: totalBytes > 0 ? totalFees / totalBytes : 0,
    median_fee_rate: rates.length > 0 ? percentile(rates, 0.5) : 0,
    max_fee_rate: rates.length > 0 ? rates[rates.length - 1] : 0
  };
}

async function mapLimit(items, limit, fn) {
  if (items.length === 0) return [];
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    for (;;) {
      const i = next;
      next += 1;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

/**
 * Incrementally sync all block headers and decode non-coinbase block fee metrics.
 * Deduplicates concurrent callers via `state.syncInFlight`.
 */
async function syncChainIndex(state, info) {
  const tip = Math.max(0, Number(info?.height ?? 0));
  const tipHash = typeof info?.tip_hash === 'string' && info.tip_hash ? info.tip_hash : null;
  const now = Date.now();
  if (
    state.lastSyncedTip === tip &&
    (!tipHash || state.lastSyncedHash === tipHash) &&
    now - state.lastSyncMs < 10_000 &&
    !hasPendingVerbose(state, tip)
  ) {
    return;
  }
  return runSingleFlight(state, 'syncInFlight', async () => {
    // Remove any stale blocks above current tip (e.g. after a reorg).
    for (const h of state.blocks.keys()) {
      if (h > tip) {
        state.blocks.delete(h);
        state.blocksDirty = true;
      }
    }

    // Find contiguous cached frontier.
    let highestCached = -1;
    for (const h of state.blocks.keys()) {
      if (h > highestCached) highestCached = h;
    }

    // Re-verify the last REORG_WINDOW blocks to detect shallow reorgs cleanly.
    const reorgStart = Math.max(0, highestCached - REORG_WINDOW + 1);
    if (highestCached >= 0) {
      const tailCheck = await getHeadersRange({
        fromHeight: reorgStart,
        count: Math.min(HEADERS_CHUNK, tip - reorgStart + 1)
      });
      let forkHeight = null;
      for (const hdr of tailCheck.headers) {
        const h = Number(hdr.height);
        const existing = state.blocks.get(h);
        if (existing && existing.hash && existing.hash !== hdr.hash) {
          forkHeight = forkHeight === null ? h : Math.min(forkHeight, h);
        }
      }
      if (forkHeight !== null) {
        for (const h of state.blocks.keys()) {
          if (h >= forkHeight) state.blocks.delete(h);
        }
        state.blocksDirty = true;
      }
    }

    // Determine lowest missing height from 0..tip.
    let firstMissing = 0;
    while (firstMissing <= tip && state.blocks.has(firstMissing)) {
      firstMissing += 1;
    }

    // Fetch missing headers in 2000-block chunks.
    let cursor = firstMissing;
    while (cursor <= tip) {
      const count = Math.min(HEADERS_CHUNK, tip - cursor + 1);
      const page = await getHeadersRange({ fromHeight: cursor, count });
      if (!page.headers || page.headers.length === 0) break;

      let maxFetched = cursor - 1;
      for (const hdr of page.headers) {
        const h = Number(hdr.height);
        if (!Number.isFinite(h)) continue;
        const existing = state.blocks.get(h);
        if (!existing || existing.hash !== hdr.hash) {
          state.blocks.set(h, summarizeHeader(hdr));
          state.blocksDirty = true;
        }
        if (h > maxFetched) maxFetched = h;
      }
      if (maxFetched < cursor) break;
      cursor = maxFetched + 1;
    }

    // Decode fee metrics for blocks that contain user transactions (newest first).
    const canFetchVerbose = !isElectrumEnabled() || hasNodeRpcConfig();
    const prunedBelow = Number(info?.pruned_below_height ?? 0);
    const pendingHeights = [];
    if (canFetchVerbose) {
      for (let h = tip; h >= 0 && pendingHeights.length < VERBOSE_BATCH_PER_SYNC; h -= 1) {
        const entry = state.blocks.get(h);
        if (!entry) continue;
        if (entry.decoded || entry.pruned) continue;
        if (h < prunedBelow) {
          entry.pruned = true;
          state.blocksDirty = true;
          continue;
        }
        pendingHeights.push(h);
      }
    }

    if (pendingHeights.length > 0) {
      await mapLimit(pendingHeights, 4, async (height) => {
        const entry = state.blocks.get(height);
        if (!entry) return;
        try {
          const block = await rpc('get_block', { height, verbose: true });
          const updated = enrichBlockFromVerbose(entry, block);
          if (updated !== entry) {
            state.blocks.set(height, updated);
            state.blocksDirty = true;
          }
        } catch (err) {
          if (/pruned/i.test(err?.message ?? '')) {
            entry.pruned = true;
            state.blocksDirty = true;
          }
        }
      });
    }

    state.lastSyncedTip = tip;
    state.lastSyncedHash = state.blocks.get(tip)?.hash ?? tipHash ?? null;
    state.lastSyncMs = Date.now();
    await persistBlocks(state);
  });
}

function hasPendingVerbose(state, tip) {
  for (let h = tip; h >= 0; h -= 1) {
    const entry = state.blocks.get(h);
    if (entry && !entry.decoded && !entry.pruned) return true;
  }
  return false;
}

async function getLocalPeersSafe() {
  if (isElectrumEnabled() && !hasNodeRpcConfig()) return [];
  try {
    const res = await rpc('peers');
    return Array.isArray(res) ? res : [];
  } catch (err) {
    if (isUnknownMethod(err)) return [];
    return [];
  }
}

/**
 * Refresh the P2P network crawl + GeoIP enrichment when stale or forced.
 * Also appends a historical network snapshot so node count over time builds up automatically.
 */
async function refreshNodes(state, info, { force = false } = {}) {
  const analyticsCfg = getAnalyticsConfig();
  const now = Date.now();
  const forceAllowed = force && now - state.lastCrawlMs >= MIN_FORCE_CRAWL_MS;
  const stale =
    forceAllowed ||
    !state.lastCrawl ||
    now - state.lastCrawlMs >= analyticsCfg.crawlIntervalMs;

  if (!stale) return state.lastCrawl;
  return runSingleFlight(state, 'crawlInFlight', async () => {
    const [localConnected, mempool] = await Promise.all([
      getLocalPeersSafe(),
      getMempool().catch(() => ({ count: 0, bytes: 0, txs: [] }))
    ]);

    const previouslySeen = (state.lastCrawl?.nodes ?? [])
      .filter((n) => n && !n.isPrivate && n.reachable)
      .map((n) => n.addr);

    const network = String(info?.network ?? 'mainnet').toLowerCase();
    const crawlPublic = analyticsCfg.crawlEnabled && network !== 'devnet';

    const crawl = await crawlNetwork({
      network,
      height: Number(info?.height ?? 0),
      tipHash: String(info?.tip_hash ?? ''),
      localConnectedPeers: localConnected,
      localKnownPeers: Array.isArray(info?.peers) ? info.peers : [],
      previouslySeenPeers: previouslySeen,
      crawlPublic
    });

    // Enrich public IPs with GeoIP metadata (cached for 7 days).
    const publicIps = crawl.nodes.filter((n) => !n.isPrivate).map((n) => n.host);
    const geoMap = await geolocateIps(publicIps);

    const enrichedNodes = crawl.nodes.map((node) => ({
      ...node,
      geo: node.isPrivate ? null : geoMap.get(node.host) ?? null
    }));

    const summary = summarizeNodes(enrichedNodes, info?.height ?? null);
    const result = {
      crawledAt: crawl.crawledAt,
      durationMs: crawl.durationMs,
      crawlEnabled: crawl.crawlEnabled,
      geoEnabled: analyticsCfg.geoEnabled,
      probedCount: crawl.probedCount,
      localConnectedCount: Number(info?.connected_peers ?? localConnected.length),
      banCount: Number(info?.ban_count ?? 0),
      summary,
      nodes: enrichedNodes
    };

    state.lastCrawl = result;
    state.lastCrawlMs = Date.now();
    await writeStoreJson(`${state.key}-nodes`, result);

    // Append a periodic time-series snapshot for Node Count / Network Health over time.
    const nowSec = Math.floor(Date.now() / 1000);
    const lastSnap = state.snapshots[state.snapshots.length - 1];
    if (!lastSnap || nowSec - Number(lastSnap.ts) >= MIN_SNAPSHOT_GAP_SECS) {
      const recentHeaders = Array.from(state.blocks.values())
        .filter((b) => b.height > 0)
        .sort((a, b) => a.height - b.height)
        .slice(-16);
      const netStats = networkStats(recentHeaders);
      const mpFees = feeStats(mempool?.txs ?? []);

      state.snapshots.push({
        ts: nowSec,
        height: Number(info?.height ?? 0),
        reachableNodes: summary.reachableCount,
        knownNodes: summary.totalKnown,
        connectedPeers: Number(info?.connected_peers ?? localConnected.length),
        syncedNodes: summary.syncedCount,
        countryCount: summary.countryCount,
        mempoolCount: Number(mempool?.count ?? info?.mempool_len ?? 0),
        mempoolBytes: Number(mempool?.bytes ?? info?.mempool_bytes ?? 0),
        mempoolMedianFee: mpFees.empty ? 0 : Number(mpFees.medium ?? 0),
        utxoCount: Number(info?.utxo_count ?? 0),
        hashrate: netStats.hashrate ?? null
      });
      await persistSnapshots(state);
    }

    return result;
  });
}

/**
 * Start a lightweight background sampler (unref'd so scripts/verify exit cleanly)
 * that periodically refreshes the block index, P2P crawl, and node count snapshots.
 */
function ensureBackgroundSampler() {
  if (backgroundTimer) return;
  const { crawlIntervalMs } = getAnalyticsConfig();
  backgroundTimer = setInterval(async () => {
    try {
      const info = await getInfo();
      const state = await getChainState(info);
      await syncChainIndex(state, info);
      await syncRichList(state, info);
      await refreshNodes(state, info, { force: false });
    } catch {
      // Node might be restarting; next tick will retry cleanly.
    }
  }, crawlIntervalMs);
  if (typeof backgroundTimer.unref === 'function') {
    backgroundTimer.unref();
  }
}

/** Wait up to `ms` for `promise` to settle without rejecting or blocking navigation indefinitely. */
function awaitBounded(promise, ms) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, ms);
    timer.unref?.();
    Promise.resolve(promise)
      .then((value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(null);
      });
  });
}

/**
 * Fetch the full analytics payload for `/analytics` and `/api/analytics`.
 */
export async function getAnalytics({ range = 'all', refresh = false } = {}) {
  const safeRange = normalizeRange(range);
  let info;
  try {
    info = await getInfo();
  } catch (err) {
    throw toExplorerError(err);
  }

  const state = await getChainState(info);
  ensureBackgroundSampler();

  const chainAndRichList = syncChainIndex(state, info).then(() => {
    const tip = Math.max(0, Number(info?.height ?? 0));
    const behind = tip - state.richList.syncedHeight;
    if (!refresh && state.richList.syncedHeight > 0 && behind > 8) {
      // Already have a rich-list snapshot; catch up in background instead of stalling navigation.
      syncRichList(state, info).catch(() => {});
      return;
    }
    return refresh
      ? syncRichList(state, info)
      : awaitBounded(syncRichList(state, info), 800);
  });

  // Never block page navigation waiting on external P2P crawl / DNS / GeoIP timeouts.
  // When a cached crawl already exists and the user did not force-refresh, serve stale-while-revalidate.
  let nodesTask;
  if (refresh) {
    nodesTask = awaitBounded(refreshNodes(state, info, { force: true }), 6_000);
  } else if (state.lastCrawl) {
    refreshNodes(state, info, { force: false }).catch(() => {});
    nodesTask = Promise.resolve(state.lastCrawl);
  } else {
    nodesTask = awaitBounded(refreshNodes(state, info, { force: false }), 1_000);
  }

  const [mempool] = await Promise.all([
    getMempool().catch(() => ({ count: 0, bytes: 0, txs: [] })),
    chainAndRichList,
    nodesTask
  ]);

  const allBlocks = Array.from(state.blocks.values());
  const chain = buildChainSeries(allBlocks, safeRange);
  const nodeHistory = buildNodeHistorySeries(state.snapshots, safeRange);
  const mpFees = feeStats(mempool?.txs ?? []);
  const richList = getCachedRichList(state, info);
  const mining = getCachedMiningAnalytics(state, info, safeRange, chain?.summary?.latestHashrate ?? null);

  return {
    generatedAt: Math.floor(Date.now() / 1000),
    range: safeRange,
    info,
    chain,
    mempool: {
      count: Number(mempool?.count ?? info?.mempool_len ?? 0),
      bytes: Number(mempool?.bytes ?? info?.mempool_bytes ?? 0),
      fees: mpFees
    },
    nodes: state.lastCrawl,
    nodeHistory,
    richList,
    mining,
    health: {
      utxoCount: Number(info?.utxo_count ?? 0),
      clockSkewWarnings: Number(info?.clock_skew_warnings ?? 0),
      dsproofCount: Number(info?.dsproof_count ?? 0),
      banCount: Number(info?.ban_count ?? 0),
      prunedBelowHeight: Number(info?.pruned_below_height ?? 0),
      txindex: Boolean(info?.txindex),
      indexedBlocks: allBlocks.length,
      pendingFeeDecode: allBlocks.filter((b) => !b.decoded && !b.pruned).length
    },
    config: publicConfig()
  };
}

/**
 * Fetch only the P2P node discovery & geography snapshot for `/api/analytics/nodes`.
 */
export async function getNodesAnalytics({ refresh = false } = {}) {
  let info;
  try {
    info = await getInfo();
  } catch (err) {
    throw toExplorerError(err);
  }
  const state = await getChainState(info);
  ensureBackgroundSampler();
  let nodes;
  if (refresh) {
    nodes = (await awaitBounded(refreshNodes(state, info, { force: true }), 6_000)) ?? state.lastCrawl;
  } else if (state.lastCrawl) {
    refreshNodes(state, info, { force: false }).catch(() => {});
    nodes = state.lastCrawl;
  } else {
    nodes = (await awaitBounded(refreshNodes(state, info, { force: false }), 1_000)) ?? state.lastCrawl;
  }
  return {
    generatedAt: Math.floor(Date.now() / 1000),
    network: info.network,
    tipHeight: info.height,
    nodes,
    nodeHistory: buildNodeHistorySeries(state.snapshots, 'all')
  };
}
