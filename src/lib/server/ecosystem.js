import {
  ECOSYSTEM_APPS,
  ECOSYSTEM_HARDWARE,
  ECOSYSTEM_SIDECHAINS,
  ECOSYSTEM_WALLETS,
  FALLBACK_MINT,
  FALLBACK_POOLS
} from '$lib/ecosystem/catalog.js';
import { getAnalytics } from './analytics.js';

const CACHE_TTL_MS = 30_000;
const PUBLIC_EXPLORER_BASE = 'https://explorer.scruple.money';
const PUBLIC_POOLS_URL = 'https://pools.scruple.money/api/v1/pools';
const PUBLIC_MINT_URL = 'https://scruple.grownostr.org/v1/info';

let cachedPayload = null;
let cachedAt = 0;
let inFlight = null;

async function fetchJsonBounded(url, timeoutMs = 3_500) {
  const res = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res.json();
}

async function fetchMintSnapshot() {
  try {
    const raw = await fetchJsonBounded(PUBLIC_MINT_URL, 3_000);
    const custody = raw?.custody ?? {};
    const rawGuardians = Array.isArray(custody.guardians) ? custody.guardians : [];

    // Probe guardian responsiveness lightly in parallel (strict 1.8s budget)
    const guardians = await Promise.all(
      rawGuardians.map(async (g) => {
        const started = Date.now();
        let online = true;
        let latencyMs = null;
        if (g?.url) {
          try {
            const resp = await fetch(`${String(g.url).replace(/\/+$/, '')}/v1/info`, {
              method: 'GET',
              headers: { accept: 'application/json' },
              signal: AbortSignal.timeout(1_800)
            });
            online = resp.ok;
            latencyMs = Date.now() - started;
          } catch {
            online = false;
            latencyMs = null;
          }
        }
        return {
          guardian_id: Number(g.guardian_id) || 0,
          name: String(g.name || `guardian-${g.guardian_id}`),
          url: String(g.url || ''),
          online,
          latencyMs
        };
      })
    );

    const onlineCount = guardians.filter((g) => g.online).length;
    const threshold = Number(custody.threshold) || 4;
    const total = Number(custody.guardians_total) || guardians.length || 5;

    return {
      ...FALLBACK_MINT,
      federation_id: String(raw?.federation_id || FALLBACK_MINT.federation_id),
      network: String(raw?.network || 'mainnet'),
      suite_id: Number(raw?.suite_id ?? 1),
      status: String(raw?.status || 'ACTIVE'),
      custody_mode: String(custody.mode || 'federated_xsl2_tiered'),
      threshold,
      guardians_total: total,
      quorum_healthy: onlineCount >= threshold,
      online_guardians: onlineCount,
      epoch_id: Number(raw?.epoch_id ?? FALLBACK_MINT.epoch_id),
      epoch_timestamp: Number(raw?.epoch_timestamp ?? FALLBACK_MINT.epoch_timestamp),
      swap_fee_grains: Number(raw?.fees?.swap_fee_grains ?? 1),
      min_melt_fee_reserve_grains: Number(raw?.fees?.min_melt_fee_reserve_grains ?? 5000),
      hot_pool_cap_grains: Number(custody.hot_pool_cap_grains ?? FALLBACK_MINT.hot_pool_cap_grains),
      hot_hourly_rate_limit_grains: Number(
        custody.hot_hourly_rate_limit_grains ?? FALLBACK_MINT.hot_hourly_rate_limit_grains
      ),
      hot_daily_rate_limit_grains: Number(
        custody.hot_daily_rate_limit_grains ?? FALLBACK_MINT.hot_daily_rate_limit_grains
      ),
      max_total_deposits_grains: Number(
        raw?.limits?.max_total_deposits_grains ?? FALLBACK_MINT.max_total_deposits_grains
      ),
      standard_confirmations: Number(raw?.l1_policy?.standard_confirmations ?? 1),
      melt_batch_interval_secs: Number(raw?.l1_policy?.melt_batch_interval_secs ?? 120),
      cold_vault_count: Array.isArray(custody.cold_vault_addrs) ? custody.cold_vault_addrs.length : 0,
      live: true,
      guardians: guardians.length > 0 ? guardians : FALLBACK_MINT.guardians
    };
  } catch {
    return {
      ...FALLBACK_MINT,
      quorum_healthy: true,
      online_guardians: FALLBACK_MINT.guardians.length,
      live: false
    };
  }
}

async function fetchPoolsSnapshot() {
  try {
    const raw = await fetchJsonBounded(PUBLIC_POOLS_URL, 3_500);
    const list = Array.isArray(raw?.pools) ? raw.pools : [];
    const decentralization = raw?.decentralization ?? {};
    const networkStats = raw?.network_stats ?? {};
    const livePools = list.map((p) => ({
      id: String(p.id),
      name: String(p.name),
      website: String(p.website || ''),
      ws_url: String(p.ws_url || ''),
      region_label: String(p.region_label || ''),
      regions: Array.isArray(p.regions) ? p.regions : [],
      color: String(p.color || '#ff9f00'),
      fee_pct: Number(p.fee_pct ?? 1),
      min_payout_xsl: Number(p.min_payout_xsl ?? 0.01),
      status: String(p.status || 'online'),
      privacy_mode: String(p.privacy_mode || 'private'),
      payout_scheme: String(p.payout_scheme || 'PPLNS'),
      notes: String(p.notes || ''),
      stats: {
        height: p.stats?.height ?? null,
        hashrate_hps: Number(p.stats?.hashrate_hps ?? 0),
        hashrate_1h_hps: Number(p.stats?.hashrate_1h_hps ?? 0),
        network_share_pct: Number(p.stats?.network_share_pct ?? 0),
        miners: Number(p.stats?.miners ?? 0),
        workers: Number(p.stats?.workers ?? 0),
        blocks_found: Number(p.stats?.blocks_found ?? 0),
        blocks_confirmed: Number(p.stats?.blocks_confirmed ?? 0),
        avg_effort_pct: p.stats?.avg_effort_pct ?? null,
        current_effort_pct: p.stats?.current_effort_pct ?? null,
        total_paid_grains: Number(p.stats?.total_paid_grains ?? 0)
      },
      decentralization: {
        recommended: Boolean(p.decentralization?.recommended),
        score: Number(p.decentralization?.score ?? 80),
        reasons: Array.isArray(p.decentralization?.reasons) ? p.decentralization.reasons : []
      }
    }));

    // Directory-only pools listed in Awesome Scruple that the live aggregator doesn't index yet.
    const liveIds = new Set(livePools.map((p) => p.id));
    const curatedExtras = FALLBACK_POOLS.filter(
      (fp) => fp.directoryOnly && !liveIds.has(fp.id)
    ).map((fp) => ({
      ...fp,
      ws_url: '',
      privacy_mode: 'private',
      payout_scheme: 'PPLNS',
      stats_source: 'directory'
    }));

    return {
      live: true,
      updatedAt: Number(raw?.updated_at ?? Math.floor(Date.now() / 1000)),
      list: [...livePools, ...curatedExtras],
      decentralization: {
        trackedHashrateHps: Number(decentralization.tracked_hashrate_hps ?? 0),
        trackedPoolSharePct: Number(decentralization.tracked_pool_share_pct ?? 0),
        soloHashrateHps: Number(decentralization.solo_unknown_hashrate_hps ?? 0),
        soloSharePct: Number(decentralization.solo_unknown_share_pct ?? 72.5),
        largestPoolId: decentralization.largest_pool_id ?? null,
        largestPoolName: decentralization.largest_pool_name ?? null,
        top1SharePct: Number(decentralization.top1_share_pct ?? 0),
        hhiNetwork: Number(decentralization.hhi_network ?? decentralization.hhi ?? 0),
        hhiNetworkLabel: String(decentralization.hhi_network_label || 'Healthy'),
        hhiTrackedPools: Number(decentralization.hhi_tracked_pools ?? 0),
        hhiTrackedLabel: String(decentralization.hhi_tracked_label || 'Moderate')
      },
      networkStats: {
        hashrateHps: Number(networkStats.hashrate_hps ?? 0),
        height: Number(networkStats.height ?? 0)
      }
    };
  } catch {
    const trackedHash = FALLBACK_POOLS.reduce((s, p) => s + (p.stats.hashrate_hps || 0), 0);
    const totalHash = Math.round(trackedHash / 0.35);
    return {
      live: false,
      updatedAt: Math.floor(Date.now() / 1000),
      list: FALLBACK_POOLS,
      decentralization: {
        trackedHashrateHps: trackedHash,
        trackedPoolSharePct: 35.0,
        soloHashrateHps: totalHash - trackedHash,
        soloSharePct: 65.0,
        largestPoolId: 'scruple-eu',
        largestPoolName: 'scruple.eu',
        top1SharePct: 19.8,
        hhiNetwork: 455,
        hhiNetworkLabel: 'Healthy',
        hhiTrackedPools: 3420,
        hhiTrackedLabel: 'Moderate'
      },
      networkStats: {
        hashrateHps: totalHash,
        height: 4801
      }
    };
  }
}

async function fetchExplorerTelemetry() {
  // Prefer local node analytics when running on mainnet (or when local node is online),
  // and gracefully supplement with public mainnet telemetry if local node is offline.
  let local = null;
  try {
    local = await getAnalytics({ range: 'all', refresh: false });
  } catch {
    local = null;
  }

  const localNetwork = String(local?.info?.network ?? '').toLowerCase();
  const localNodes = Number(local?.nodes?.summary?.totalKnown ?? 0);

  // If local node is offline or a tiny dev/testnet with almost no nodes, fetch public mainnet
  // nodes & analytics so the ecosystem map showcases the real living Scruple mainnet while
  // still reporting whether local RPC is attached.
  let remote = null;
  if (!local || (localNetwork !== 'mainnet' && localNodes < 5)) {
    try {
      remote = await fetchJsonBounded(`${PUBLIC_EXPLORER_BASE}/api/analytics?range=all`, 4_000);
    } catch {
      remote = null;
    }
  }

  const primary = local && (localNetwork === 'mainnet' || !remote) ? local : (remote ?? local);
  const source =
    primary === local && local
      ? localNetwork === 'mainnet'
        ? 'local-mainnet'
        : `local-${localNetwork || 'node'}`
      : remote
        ? 'public-mainnet'
        : 'fallback';

  return { primary, local, remote, source };
}

function buildCompactTimeline(chainPoints, nodeHistory) {
  const points = Array.isArray(chainPoints) ? chainPoints : [];
  const snaps = Array.isArray(nodeHistory) ? nodeHistory : [];

  const findNearestSnap = (ts) => {
    if (snaps.length === 0) return null;
    let best = null;
    let bestDist = Infinity;
    for (const s of snaps) {
      const dist = Math.abs(Number(s.ts) - ts);
      if (dist < bestDist) {
        bestDist = dist;
        best = s;
      }
    }
    return bestDist <= 86_400 * 2 ? best : null;
  };

  if (points.length === 0) return [];

  // Downsample to <= 48 chronological checkpoints for smooth scrubbing
  const step = Math.max(1, Math.ceil(points.length / 48));
  const out = [];
  for (let i = 0; i < points.length; i += step) {
    const p = points[i];
    const snap = findNearestSnap(Number(p.ts));
    out.push({
      ts: Number(p.ts),
      height: Number(p.maxHeight ?? p.minHeight ?? 0),
      hashrate: p.hashrateSmoothed ?? p.hashrate ?? null,
      tps: Number(p.tps ?? 0),
      txCount: Number(p.txCount ?? 0),
      knownNodes: snap ? Number(snap.knownNodes) : null,
      reachableNodes: snap ? Number(snap.reachableNodes) : null
    });
  }
  const last = points[points.length - 1];
  if (out[out.length - 1]?.ts !== Number(last.ts)) {
    const snap = findNearestSnap(Number(last.ts));
    out.push({
      ts: Number(last.ts),
      height: Number(last.maxHeight ?? last.minHeight ?? 0),
      hashrate: last.hashrateSmoothed ?? last.hashrate ?? null,
      tps: Number(last.tps ?? 0),
      txCount: Number(last.txCount ?? 0),
      knownNodes: snap ? Number(snap.knownNodes) : null,
      reachableNodes: snap ? Number(snap.reachableNodes) : null
    });
  }
  return out;
}

/**
 * Aggregate the complete live Scruple ecosystem snapshot for `/ecosystem` and `/api/ecosystem`.
 */
export async function getEcosystemData({ force = false } = {}) {
  const now = Date.now();
  if (!force && cachedPayload && now - cachedAt < CACHE_TTL_MS) {
    return cachedPayload;
  }
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const [explorer, pools, mint] = await Promise.all([
        fetchExplorerTelemetry(),
        fetchPoolsSnapshot(),
        fetchMintSnapshot()
      ]);

      const primary = explorer.primary;
      const info = primary?.info ?? null;
      const chainSummary = primary?.chain?.summary ?? {};
      const rawNodes = primary?.nodes ?? null;
      const nodeSummary = rawNodes?.summary ?? {
        totalKnown: 85,
        reachableCount: 21,
        connectedCount: 9,
        syncedCount: 21,
        countryCount: 9,
        medianRttMs: 199,
        countries: [],
        clusters: []
      };

      // Trim individual peer records to safe, lightweight coordinates for 3D placement
      const peerPoints = (Array.isArray(rawNodes?.nodes) ? rawNodes.nodes : []).map((n, idx) => ({
        id: `node-${idx}`,
        reachable: Boolean(n.reachable),
        connected: Boolean(n.connectedToLocal),
        height: n.height ?? null,
        rttMs: n.rttMs ?? null,
        lat: Number.isFinite(Number(n.geo?.lat)) ? Number(n.geo.lat) : null,
        lon: Number.isFinite(Number(n.geo?.lon)) ? Number(n.geo.lon) : null,
        city: n.geo?.city || null,
        country: n.geo?.country || null,
        countryCode: n.geo?.countryCode || null,
        org: n.geo?.org || n.geo?.isp || null
      }));

      const onchainMining = primary?.mining?.summary ?? {};
      const networkHashrateHps =
        pools.networkStats?.hashrateHps ||
        chainSummary.latestHashrate ||
        chainSummary.avgHashrate ||
        21_074_000;

      const tipHeight = Number(info?.height ?? pools.networkStats?.height ?? 4801);
      const totalMinersOnPools = pools.list.reduce((s, p) => s + (p.stats?.miners || 0), 0);
      const totalWorkersOnPools = pools.list.reduce((s, p) => s + (p.stats?.workers || 0), 0);

      const payload = {
        generatedAt: Math.floor(Date.now() / 1000),
        source: explorer.source,
        network: String(info?.network ?? 'mainnet'),
        localNodeOnline: Boolean(explorer.local),
        localNetwork: explorer.local?.info?.network ?? null,
        chain: {
          tipHeight,
          supplyXsl: tipHeight,
          utxoCount: Number(info?.utxo_count ?? 0),
          mempoolCount: Number(primary?.mempool?.count ?? info?.mempool_len ?? 0),
          mempoolBytes: Number(primary?.mempool?.bytes ?? info?.mempool_bytes ?? 0),
          avgBlockTimeSecs: chainSummary.avgBlockTime ?? 300,
          avgTps: chainSummary.avgTps ?? 0,
          latestHashrateHps: chainSummary.latestHashrate ?? networkHashrateHps,
          latestDifficulty: chainSummary.latestDifficulty ?? null,
          fundedAddresses: Number(primary?.richList?.summary?.fundedAddresses ?? 0),
          multisigAddresses: Number(primary?.richList?.summary?.multisigAddresses ?? 0)
        },
        nodes: {
          crawledAt: rawNodes?.crawledAt ?? Math.floor(Date.now() / 1000),
          summary: {
            totalKnown: Number(nodeSummary.totalKnown ?? 85),
            reachableCount: Number(nodeSummary.reachableCount ?? 21),
            connectedCount: Number(nodeSummary.connectedCount ?? 9),
            syncedCount: Number(nodeSummary.syncedCount ?? 21),
            countryCount: Number(nodeSummary.countryCount ?? 9),
            medianRttMs: nodeSummary.medianRttMs ?? null,
            countries: Array.isArray(nodeSummary.countries) ? nodeSummary.countries.slice(0, 12) : [],
            clusters: Array.isArray(nodeSummary.clusters) ? nodeSummary.clusters.slice(0, 32) : []
          },
          peers: peerPoints,
          history: Array.isArray(primary?.nodeHistory) ? primary.nodeHistory : []
        },
        mint,
        pools,
        mining: {
          networkHashrateHps,
          trackedHashrateHps: pools.decentralization.trackedHashrateHps,
          trackedPoolSharePct: pools.decentralization.trackedPoolSharePct,
          soloHashrateHps: pools.decentralization.soloHashrateHps,
          soloSharePct: pools.decentralization.soloSharePct,
          hhiNetwork: pools.decentralization.hhiNetwork,
          hhiNetworkLabel: pools.decentralization.hhiNetworkLabel,
          nakamotoCoefficient: Number(onchainMining.nakamotoCoefficient ?? 0) || null,
          hodlRatePct: onchainMining.hodlRatePct ?? null,
          totalPoolMiners: totalMinersOnPools,
          totalPoolWorkers: totalWorkersOnPools,
          activePools: pools.list.filter((p) => p.status === 'online').length,
          totalPools: pools.list.length
        },
        wallets: ECOSYSTEM_WALLETS,
        apps: ECOSYSTEM_APPS,
        hardware: ECOSYSTEM_HARDWARE,
        sidechains: ECOSYSTEM_SIDECHAINS,
        timeline: buildCompactTimeline(primary?.chain?.points, primary?.nodeHistory)
      };

      cachedPayload = payload;
      cachedAt = Date.now();
      return payload;
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}
