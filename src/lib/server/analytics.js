import {
  buildChainSeries,
  buildNodeHistorySeries,
  normalizeRange,
  summarizeNodes
} from '$lib/analytics.js';
import { feeStats, networkStats, percentile } from '$lib/format.js';
import { getAnalyticsConfig, publicConfig } from './config.js';
import { getHeadersRange, getInfo, getMempool, toExplorerError } from './explorer.js';
import { geolocateIps } from './geo.js';
import { crawlNetwork } from './p2p.js';
import { isUnknownMethod, rpc } from './rpc.js';
import { readStoreJson, writeStoreJson } from './store.js';

const REORG_WINDOW = 12;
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

async function getChainState(info) {
  const key = chainKey(info);
  let state = chainStates.get(key);
  if (state) return state;

  state = {
    key,
    loaded: false,
    /** @type {Map<number, any>} */
    blocks: new Map(),
    /** @type {any[]} */
    snapshots: [],
    /** @type {any} */
    lastCrawl: null,
    lastCrawlMs: 0,
    lastSyncMs: 0,
    lastSyncedTip: -1,
    syncInFlight: null,
    crawlInFlight: null,
    blocksDirty: false
  };
  chainStates.set(key, state);

  const [savedBlocks, savedSnapshots, savedCrawl] = await Promise.all([
    readStoreJson(`${key}-blocks`, null),
    readStoreJson(`${key}-snapshots`, null),
    readStoreJson(`${key}-nodes`, null)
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

  state.loaded = true;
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

function summarizeHeader(header) {
  const txCount = Math.max(0, Number(header.tx_count) || 0);
  const coinbaseOnly = txCount <= 1;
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
  const now = Date.now();
  if (
    state.lastSyncedTip === tip &&
    now - state.lastSyncMs < 10_000 &&
    !hasPendingVerbose(state, tip)
  ) {
    return;
  }
  if (state.syncInFlight) return state.syncInFlight;

  state.syncInFlight = (async () => {
    try {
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
      const prunedBelow = Number(info?.pruned_below_height ?? 0);
      const pendingHeights = [];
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
      state.lastSyncMs = Date.now();
      await persistBlocks(state);
    } finally {
      state.syncInFlight = null;
    }
  })();

  return state.syncInFlight;
}

function hasPendingVerbose(state, tip) {
  for (let h = tip; h >= 0; h -= 1) {
    const entry = state.blocks.get(h);
    if (entry && !entry.decoded && !entry.pruned) return true;
  }
  return false;
}

async function getLocalPeersSafe() {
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
  if (state.crawlInFlight) return state.crawlInFlight;

  state.crawlInFlight = (async () => {
    try {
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
    } finally {
      state.crawlInFlight = null;
    }
  })();

  return state.crawlInFlight;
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
      await refreshNodes(state, info, { force: false });
    } catch {
      // Node might be restarting; next tick will retry cleanly.
    }
  }, crawlIntervalMs);
  if (typeof backgroundTimer.unref === 'function') {
    backgroundTimer.unref();
  }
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

  const [mempool] = await Promise.all([
    getMempool().catch(() => ({ count: 0, bytes: 0, txs: [] })),
    syncChainIndex(state, info),
    refreshNodes(state, info, { force: Boolean(refresh) })
  ]);

  const allBlocks = Array.from(state.blocks.values());
  const chain = buildChainSeries(allBlocks, safeRange);
  const nodeHistory = buildNodeHistorySeries(state.snapshots, safeRange);
  const mpFees = feeStats(mempool?.txs ?? []);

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
  const nodes = await refreshNodes(state, info, { force: Boolean(refresh) });
  return {
    generatedAt: Math.floor(Date.now() / 1000),
    network: info.network,
    tipHeight: info.height,
    nodes,
    nodeHistory: buildNodeHistorySeries(state.snapshots, 'all')
  };
}
