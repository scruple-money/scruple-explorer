<script>
  import { onMount, untrack } from 'svelte';
  import { replaceState } from '$app/navigation';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import HashLink from '$lib/components/HashLink.svelte';
  import NodeWorldMap from '$lib/components/NodeWorldMap.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import TimeSeriesChart from '$lib/components/TimeSeriesChart.svelte';
  import {
    ANALYTICS_RANGES,
    countryFlag,
    formatTps
  } from '$lib/analytics.js';
  import {
    formatAge,
    formatBytes,
    formatCompact,
    formatCount,
    formatDuration,
    formatFeeRate,
    formatGrains,
    formatHashrate,
    formatWork,
    formatXsl,
    GRAINS_PER_XSL,
    TARGET_BLOCK_SECONDS
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';
  import { live } from '$lib/live.svelte.js';

  let { data } = $props();

  let analytics = $state(untrack(() => data.analytics));
  let range = $state(untrack(() => data.range ?? 'all'));
  let error = $state(untrack(() => data.error));
  let code = $state(untrack(() => data.code));
  let loading = $state(false);

  // Interactive chart mode toggles
  let hashMode = $state('hashrate'); // 'hashrate' | 'difficulty'
  let feeMode = $state('rate'); // 'rate' | 'total'
  let nodeFilter = $state('all'); // 'all' | 'reachable' | 'connected' | 'private'
  let nodeQuery = $state('');
  let richTypeFilter = $state('all'); // 'all' | 'v1' | 'v2'
  let richQuery = $state('');
  let richPage = $state(0);
  const RICH_PAGE_SIZE = 25;
  let minerTypeFilter = $state('all'); // 'all' | 'pool' | 'solo'
  let minerSort = $state('blocks'); // 'blocks' | 'treasury'
  let expandedPayouts = $state({});

  $effect(() => {
    analytics = data.analytics;
    range = data.range ?? 'all';
    error = data.error;
    code = data.code;
  });

  let info = $derived(analytics?.info ?? null);
  let chain = $derived(analytics?.chain ?? null);
  let summary = $derived(chain?.summary ?? null);
  let points = $derived(chain?.points ?? []);
  let spanSeconds = $derived(chain?.spanSeconds ?? 86_400);
  let nodesData = $derived(analytics?.nodes ?? null);
  let nodeSummary = $derived(nodesData?.summary ?? null);
  let nodeList = $derived(nodesData?.nodes ?? []);
  let nodeHistory = $derived(analytics?.nodeHistory ?? []);
  let richList = $derived(analytics?.richList ?? null);
  let richSummary = $derived(richList?.summary ?? null);
  let richStatus = $derived(richList?.status ?? null);
  let richTiers = $derived(richList?.tiers ?? []);
  let richEntries = $derived(richList?.entries ?? []);
  let mining = $derived(analytics?.mining ?? null);
  let miningSummary = $derived(mining?.summary ?? null);
  let miningStatus = $derived(mining?.status ?? null);
  let miningTrend = $derived(mining?.trend ?? null);
  let miningEntities = $derived(mining?.entities ?? []);
  let miningPayouts = $derived(mining?.payouts ?? []);
  let health = $derived(analytics?.health ?? null);
  let mempool = $derived(analytics?.mempool ?? null);

  let filteredMiners = $derived.by(() => {
    const list = miningEntities.filter((e) => {
      if (minerTypeFilter === 'pool' && e.type !== 'pool') return false;
      if (minerTypeFilter === 'solo' && e.type !== 'solo') return false;
      return true;
    });
    if (minerSort === 'treasury') {
      return list.slice().sort((a, b) => {
        const ta = BigInt(a.treasuryGrains || '0');
        const tb = BigInt(b.treasuryGrains || '0');
        if (tb !== ta) return tb > ta ? 1 : -1;
        return b.windowBlocks - a.windowBlocks;
      });
    }
    return list;
  });

  let maxMinerShare = $derived(
    filteredMiners.length > 0
      ? Math.max(1, ...filteredMiners.map((e) => Number(e.windowSharePct) || 0))
      : 100
  );

  function togglePayoutBreakdown(txid) {
    if (expandedPayouts[txid]) {
      const next = { ...expandedPayouts };
      delete next[txid];
      expandedPayouts = next;
    } else {
      expandedPayouts = { ...expandedPayouts, [txid]: true };
    }
  }

  let filteredRichList = $derived.by(() => {
    const q = richQuery.trim().toLowerCase();
    return richEntries.filter((entry) => {
      if (richTypeFilter === 'v1' && entry.version !== 1) return false;
      if (richTypeFilter === 'v2' && entry.version !== 2) return false;
      if (!q) return true;
      const hay = [entry.address, entry.bech32m, entry.legacy, entry.hash]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  });

  let richTotalPages = $derived(Math.max(1, Math.ceil(filteredRichList.length / RICH_PAGE_SIZE)));
  let safeRichPage = $derived(Math.min(richPage, richTotalPages - 1));
  let pagedRichList = $derived(
    filteredRichList.slice(safeRichPage * RICH_PAGE_SIZE, (safeRichPage + 1) * RICH_PAGE_SIZE)
  );
  let maxRichShare = $derived(
    richEntries.length > 0 ? Math.max(1, Number(richEntries[0].supplyPct) || 1) : 100
  );

  function formatSharePct(pct) {
    const n = Number(pct);
    if (!Number.isFinite(n) || n <= 0) return '0%';
    if (n < 0.01) return '< 0.01%';
    return `${n.toFixed(2)}%`;
  }

  let feePointsXsl = $derived(
    points.map((p) => ({
      ...p,
      totalFeesXsl:
        p.totalFeesGrains === null || p.totalFeesGrains === undefined
          ? null
          : Number(p.totalFeesGrains) / Number(GRAINS_PER_XSL)
    }))
  );

  let nodeHistorySpan = $derived.by(() => {
    if (nodeHistory.length < 2) return 3_600;
    return Math.max(60, Number(nodeHistory[nodeHistory.length - 1].ts) - Number(nodeHistory[0].ts));
  });

  let filteredNodes = $derived.by(() => {
    const q = nodeQuery.trim().toLowerCase();
    return nodeList.filter((n) => {
      if (nodeFilter === 'reachable' && !n.reachable) return false;
      if (nodeFilter === 'connected' && !n.connectedToLocal) return false;
      if (nodeFilter === 'private' && !n.isPrivate) return false;
      if (!q) return true;
      const hay = [
        n.addr,
        n.geo?.country,
        n.geo?.countryCode,
        n.geo?.city,
        n.geo?.region,
        n.geo?.org,
        ...(n.sources ?? [])
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  });

  async function fetchRange(nextRange, forceRefresh = false) {
    if (loading) return;
    loading = true;
    range = nextRange;
    try {
      const qs = new URLSearchParams({ range: nextRange });
      if (forceRefresh) qs.set('refresh', '1');
      const response = await fetch(withBase(`/api/analytics?${qs.toString()}`), {
        headers: { accept: 'application/json' }
      });
      const body = await response.json();
      if (!response.ok) {
        error = body.error ?? 'Could not load analytics data.';
        code = body.code ?? 'error';
      } else {
        analytics = body;
        error = null;
        code = null;
        try {
          const nextUrl = `${withBase('/analytics')}${nextRange === 'all' ? '' : `?range=${nextRange}`}`;
          replaceState(nextUrl, {});
        } catch {
          // Ignore navigation state errors during hydration.
        }
      }
    } catch (err) {
      error = err?.message ?? 'Could not reach explorer analytics API.';
      code = 'network';
    } finally {
      loading = false;
    }
  }

  let lastAnalyticsSync = Date.now();
  let seenBlockSeq = untrack(() => live.blockSeq);

  $effect(() => {
    const seq = live.blockSeq;
    if (seq !== seenBlockSeq) {
      seenBlockSeq = seq;
      if (document.visibilityState === 'visible' && Date.now() - lastAnalyticsSync > 20_000) {
        lastAnalyticsSync = Date.now();
        fetchRange(range, false);
      }
    }
  });

  onMount(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        lastAnalyticsSync = Date.now();
        fetchRange(range, false);
      }
    }, 60_000);
    return () => clearInterval(timer);
  });

  function nodeSyncStatus(node) {
    if (!node.reachable) return { label: 'Unreachable', cls: 'dim' };
    const tip = Number(info?.height);
    if (!Number.isFinite(tip) || node.height === null || node.height === undefined) {
      return { label: 'Reachable', cls: 'blue' };
    }
    const diff = Math.abs(Number(node.height) - tip);
    if (diff <= 2) return { label: 'Synced', cls: 'green' };
    return { label: `Lagging (${tip - Number(node.height)})`, cls: 'gold' };
  }

  function formatFeesAxis(xsl) {
    const n = Number(xsl);
    if (!Number.isFinite(n)) return '—';
    if (n === 0) return '0 XSL';
    if (n < 0.0001) return `${n.toFixed(6)}`;
    if (n < 0.01) return `${n.toFixed(4)}`;
    return `${n.toFixed(3)} XSL`;
  }

  function bucketTooltipMeta(pt) {
    const rows = [];
    if (pt.blocks > 0 && pt.minHeight !== null && pt.maxHeight !== null) {
      const hRange =
        pt.minHeight === pt.maxHeight
          ? `#${formatCount(pt.minHeight)}`
          : `#${formatCount(pt.minHeight)}–#${formatCount(pt.maxHeight)}`;
      rows.push({ label: 'Blocks', value: `${formatCount(pt.blocks)} (${hRange})` });
    } else {
      rows.push({ label: 'Blocks', value: '0' });
    }
    if (pt.txCount !== undefined) {
      rows.push({
        label: 'Transactions',
        value: `${formatCount(pt.txCount)} (${formatCount(pt.nonCoinbaseTxs)} user)`
      });
    }
    return rows;
  }

  const RANGE_LABELS = {
    '24h': '24H',
    '7d': '7D',
    '30d': '30D',
    all: 'ALL'
  };
</script>

<SeoHead
  title="Network Analytics — Scruple Explorer"
  description="Live Scruple (XSL / ℈) network analytics: transactions per second, hashrate, difficulty, mining fee rates, block utilization, address rich list, node count, and geographic node distribution."
  path={withBase('/analytics')}
/>

<section class="container section">
  <div class="analytics-head">
    <div>
      <div class="eyebrow">
        Network Activity &amp; Health
        {#if info?.network}
          <span>· {info.network}</span>
        {/if}
        {#if info?.height !== undefined}
          <span>· height #{formatCount(info.height)}</span>
        {/if}
      </div>
      <h1 class="mt-1">Analytics</h1>
    </div>

    <div class="controls">
      <div class="range-group" role="group" aria-label="Timeframe">
        {#each ANALYTICS_RANGES as r}
          <button
            type="button"
            class="range-btn"
            class:active={range === r}
            disabled={loading}
            onclick={() => fetchRange(r, false)}
          >
            {RANGE_LABELS[r]}
          </button>
        {/each}
      </div>
      <button
        type="button"
        class="btn ghost sm"
        disabled={loading}
        onclick={() => fetchRange(range, true)}
      >
        {loading ? 'Updating…' : 'Refresh'}
      </button>
    </div>
  </div>

  {#if error && !analytics}
    <div class="mt-3">
      <ErrorNotice
        title="Analytics unavailable"
        message={error}
        code={code}
        hints={[
          'Confirm the Scruple node JSON-RPC is running and reachable from the explorer.',
          'Check SCRUPLE_RPC_URL and SCRUPLE_COOKIE_FILE in the explorer environment.'
        ]}
        retryHref="/analytics"
      />
    </div>
  {:else if analytics}
    {#if error}
      <div class="warning mt-2">{error}</div>
    {/if}

    <!-- Top KPI strip -->
    <div class="stat-grid mt-3">
      <div class="stat-card highlight">
        <span class="label">Network Hashrate</span>
        <span class="value mono">
          {summary?.latestHashrate ? formatHashrate(summary.latestHashrate) : '—'}
        </span>
        <span class="sub mono">
          avg {summary?.avgHashrate ? formatHashrate(summary.avgHashrate) : '—'} · work {formatWork(summary?.latestDifficulty)}
        </span>
      </div>

      <div class="stat-card">
        <span class="label">Transactions / sec</span>
        <span class="value mono">{formatTps(summary?.avgTps ?? 0)}</span>
        <span class="sub mono">
          {formatCount(summary?.totalTxs ?? 0)} txs ({formatCount(summary?.nonCoinbaseTxs ?? 0)} user)
        </span>
      </div>

      <div class="stat-card gold">
        <span class="label">Mining Fee Rate</span>
        <span class="value mono">
          {summary?.avgFeeRate === null || summary?.avgFeeRate === undefined
            ? '—'
            : formatFeeRate(summary.avgFeeRate)}
        </span>
        <span class="sub mono">
          {formatXsl(summary?.totalFeesGrains ?? 0)} fees
          {#if summary?.feeSharePct !== null && summary?.feeSharePct !== undefined}
            · {summary.feeSharePct.toFixed(2)}% of reward
          {/if}
        </span>
      </div>

      <div class="stat-card green">
        <span class="label">Active Nodes</span>
        <span class="value mono">
          {formatCount(nodeSummary?.reachableCount ?? 0)}
          <span class="sub-inline">/ {formatCount(nodeSummary?.totalKnown ?? 0)}</span>
        </span>
        <span class="sub mono">
          {formatCount(nodesData?.localConnectedCount ?? 0)} connected · {formatCount(nodeSummary?.syncedCount ?? 0)} synced
        </span>
      </div>

      <div class="stat-card">
        <span class="label">Node Geography</span>
        <span class="value mono">
          {formatCount(nodeSummary?.countryCount ?? 0)}
          {nodeSummary?.countryCount === 1 ? 'country' : 'countries'}
        </span>
        <span class="sub mono">
          {formatCount(nodeSummary?.geolocatedCount ?? 0)} mapped ·
          {nodeSummary?.medianRttMs !== null && nodeSummary?.medianRttMs !== undefined
            ? `${Math.round(nodeSummary.medianRttMs)} ms median RTT`
            : 'RTT —'}
        </span>
      </div>

      <div class="stat-card">
        <span class="label">Avg Block Time</span>
        <span class="value mono">
          {summary?.avgBlockTime ? formatDuration(summary.avgBlockTime) : '—'}
        </span>
        <span class="sub mono">
          target 5m · {formatCount(summary?.blockCount ?? 0)} blocks in window
        </span>
      </div>

      <div class="stat-card">
        <span class="label">Avg Block Size</span>
        <span class="value mono">
          {summary?.avgBlockBytes !== null && summary?.avgBlockBytes !== undefined
            ? formatBytes(summary.avgBlockBytes)
            : '—'}
        </span>
        <span class="sub mono">
          {summary?.avgFullnessPct !== null && summary?.avgFullnessPct !== undefined
            ? `${summary.avgFullnessPct.toFixed(2)}% of 1 MB`
            : '—'}
          · {formatBytes(summary?.totalBytes ?? 0)} total
        </span>
      </div>

      <div class="stat-card">
        <span class="label">Ledger &amp; Mempool Health</span>
        <span class="value mono">{formatCount(health?.utxoCount ?? 0)} UTXOs</span>
        <span class="sub mono">
          {formatCount(mempool?.count ?? 0)} pending · {formatCount(health?.clockSkewWarnings ?? 0)} skew · {formatCount(health?.dsproofCount ?? 0)} dsproofs
        </span>
      </div>
    </div>

    {#if health && health.pendingFeeDecode > 0}
      <div class="note mt-3">
        Backfilling historical transaction fee metrics in the background
        ({formatCount(health.pendingFeeDecode)} non-coinbase block{health.pendingFeeDecode === 1 ? '' : 's'} remaining;
        {summary?.decodedCoveragePct?.toFixed(0) ?? 0}% of this window decoded).
        Refresh in a few seconds for full coverage.
      </div>
    {/if}

    <!-- Primary time-series charts -->
    <div class="charts-grid mt-3">
      <!-- 1. Transactions / sec -->
      <div class="box">
        <div class="box-title">
          <span>Transactions / Second</span>
          <span class="mono tiny muted">
            bucket {formatDuration(chain?.bucketSeconds ?? 300)} · peak {formatTps(summary?.peakTps ?? 0)}
          </span>
        </div>
        <TimeSeriesChart
          points={points}
          spanSeconds={spanSeconds}
          ariaLabel="Transactions per second over time"
          yFormat={(v) => formatTps(v).replace(' tx/s', '')}
          series={[
            {
              key: 'tps',
              label: 'Total TPS',
              color: '#00ddff',
              area: true,
              format: (v) => formatTps(v)
            },
            {
              key: 'userTps',
              label: 'User (non-coinbase) TPS',
              color: '#83fd00',
              dashed: true,
              format: (v) => formatTps(v)
            }
          ]}
          tooltipExtra={bucketTooltipMeta}
          emptyTitle="Not enough block data"
          emptyMessage="Transaction throughput appears once blocks are indexed."
        />
      </div>

      <!-- 2. Hashrate & Difficulty -->
      <div class="box">
        <div class="box-title">
          <span>{hashMode === 'hashrate' ? 'Hashrate Over Time' : 'Difficulty (Expected Work)'}</span>
          <div class="mini-toggle" role="group" aria-label="Hashrate or Difficulty">
            <button
              type="button"
              class:active={hashMode === 'hashrate'}
              onclick={() => (hashMode = 'hashrate')}
            >Hashrate</button>
            <button
              type="button"
              class:active={hashMode === 'difficulty'}
              onclick={() => (hashMode = 'difficulty')}
            >Difficulty</button>
          </div>
        </div>
        {#if hashMode === 'hashrate'}
          <TimeSeriesChart
            points={points}
            spanSeconds={spanSeconds}
            ariaLabel="Network hashrate over time"
            yFormat={(v) => formatHashrate(v)}
            series={[
              {
                key: 'hashrateSmoothed',
                label: 'Smoothed hashrate',
                color: '#00ddff',
                area: true,
                format: (v) => formatHashrate(v)
              },
              {
                key: 'hashrate',
                label: 'Bucket hashrate',
                color: '#4c8dff',
                dashed: true,
                strokeWidth: 1.3,
                format: (v) => formatHashrate(v)
              }
            ]}
            tooltipExtra={(pt) => [
              ...bucketTooltipMeta(pt),
              { label: 'Avg work/block', value: formatWork(pt.difficulty) }
            ]}
            emptyTitle="No hashrate history"
            emptyMessage="Hashrate estimates appear once at least two post-genesis blocks exist."
          />
        {:else}
          <TimeSeriesChart
            points={points}
            spanSeconds={spanSeconds}
            ariaLabel="Mining difficulty over time"
            yFormat={(v) => formatCompact(v)}
            minY={null}
            series={[
              {
                key: 'difficulty',
                label: 'Expected hashes / block',
                color: '#ff9f00',
                area: true,
                format: (v) => `${formatCompact(v)} hashes`
              }
            ]}
            tooltipExtra={(pt) => [
              ...bucketTooltipMeta(pt),
              { label: 'Est. hashrate', value: pt.hashrate ? formatHashrate(pt.hashrate) : '—' }
            ]}
            emptyTitle="No difficulty history"
            emptyMessage="Difficulty adjusts per block via LWMA."
          />
        {/if}
      </div>

      <!-- 3. Mining Fee Rate & Total Fees -->
      <div class="box">
        <div class="box-title">
          <span>{feeMode === 'rate' ? 'Mining Fee Rate' : 'Total Mining Fees'}</span>
          <div class="mini-toggle" role="group" aria-label="Fee rate or total fees">
            <button
              type="button"
              class:active={feeMode === 'rate'}
              onclick={() => (feeMode = 'rate')}
            >gr/B</button>
            <button
              type="button"
              class:active={feeMode === 'total'}
              onclick={() => (feeMode = 'total')}
            >Total XSL</button>
          </div>
        </div>
        {#if feeMode === 'rate'}
          <TimeSeriesChart
            points={points}
            spanSeconds={spanSeconds}
            ariaLabel="Mining fee rate in grains per byte over time"
            yFormat={(v) => `${Number(v).toFixed(v < 10 ? 1 : 0)} gr/B`}
            referenceLine={{ value: 1, label: '1 gr/B relay floor', color: '#83fd00' }}
            series={[
              {
                key: 'avgFeeRate',
                label: 'Avg fee rate',
                color: '#ff9f00',
                area: true,
                format: (v) => formatFeeRate(v)
              },
              {
                key: 'medianFeeRate',
                label: 'Median fee rate',
                color: '#00ddff',
                dashed: true,
                format: (v) => formatFeeRate(v)
              }
            ]}
            tooltipExtra={(pt) => [
              ...bucketTooltipMeta(pt),
              {
                label: 'Bucket fees',
                value: pt.totalFeesGrains !== null ? formatXsl(pt.totalFeesGrains) : '—'
              }
            ]}
            emptyTitle="No fee data decoded"
            emptyMessage="Fee rates appear once blocks with transactions are decoded."
          />
        {:else}
          <TimeSeriesChart
            points={feePointsXsl}
            spanSeconds={spanSeconds}
            ariaLabel="Total mining fees paid in XSL over time"
            yFormat={formatFeesAxis}
            series={[
              {
                key: 'totalFeesXsl',
                label: 'Fees paid to miners',
                color: '#ff9f00',
                type: 'bar',
                format: (v) => `${Number(v).toFixed(6)} XSL`
              }
            ]}
            tooltipExtra={(pt) => [
              ...bucketTooltipMeta(pt),
              {
                label: 'Fee share of reward',
                value: pt.feeSharePct !== null ? `${pt.feeSharePct.toFixed(3)}%` : '—'
              }
            ]}
            emptyTitle="No fee history"
            emptyMessage="Block transaction fees appear once blocks are decoded."
          />
        {/if}
      </div>

      <!-- 4. Block Size & Utilization -->
      <div class="box">
        <div class="box-title">
          <span>Block Size &amp; Fullness</span>
          <span class="mono tiny muted">1 MB consensus cap</span>
        </div>
        <TimeSeriesChart
          points={points}
          spanSeconds={spanSeconds}
          ariaLabel="Average block size over time"
          yFormat={(v) => formatBytes(v)}
          series={[
            {
              key: 'avgBlockBytes',
              label: 'Avg block size',
              color: '#4c8dff',
              area: true,
              format: (v) => formatBytes(v)
            }
          ]}
          tooltipExtra={(pt) => [
            ...bucketTooltipMeta(pt),
            {
              label: 'Block fullness',
              value: pt.fullnessPct !== null ? `${pt.fullnessPct.toFixed(2)}%` : '—'
            },
            { label: 'Bucket data', value: formatBytes(pt.totalBytes) }
          ]}
          emptyTitle="No block size history"
          emptyMessage="Block sizes appear once headers are indexed."
        />
      </div>

      <!-- 5. Block Interval Cadence -->
      <div class="box">
        <div class="box-title">
          <span>Block Interval Cadence</span>
          <span class="mono tiny muted">LWMA · 5m target</span>
        </div>
        <TimeSeriesChart
          points={points}
          spanSeconds={spanSeconds}
          ariaLabel="Average block interval over time"
          yFormat={(v) => formatDuration(v)}
          referenceLine={{ value: TARGET_BLOCK_SECONDS, label: '5m target', color: '#ff9f00' }}
          series={[
            {
              key: 'avgBlockTime',
              label: 'Avg block interval',
              color: '#00ddff',
              type: 'bar',
              format: (v) => formatDuration(v)
            }
          ]}
          tooltipExtra={bucketTooltipMeta}
          emptyTitle="Not enough blocks"
          emptyMessage="Block intervals require at least two post-genesis blocks."
        />
      </div>

      <!-- 6. Network Nodes Over Time -->
      <div class="box">
        <div class="box-title">
          <span>Network Nodes Over Time</span>
          <span class="mono tiny muted">
            {formatCount(nodeHistory.length)} snapshot{nodeHistory.length === 1 ? '' : 's'}
          </span>
        </div>
        <TimeSeriesChart
          points={nodeHistory}
          spanSeconds={nodeHistorySpan}
          ariaLabel="Discovered and reachable Scruple nodes over time"
          yFormat={(v) => `${Math.round(v)}`}
          series={[
            {
              key: 'reachableNodes',
              label: 'Reachable nodes',
              color: '#00ddff',
              area: true,
              format: (v) => `${formatCount(v)} reachable`
            },
            {
              key: 'knownNodes',
              label: 'Known nodes',
              color: '#4c8dff',
              dashed: true,
              format: (v) => `${formatCount(v)} known`
            },
            {
              key: 'connectedPeers',
              label: 'Local connected',
              color: '#83fd00',
              format: (v) => `${formatCount(v)} connected`
            }
          ]}
          tooltipExtra={(pt) => [
            { label: 'Synced to tip', value: formatCount(pt.syncedNodes ?? 0) },
            { label: 'Countries', value: formatCount(pt.countryCount ?? 0) },
            { label: 'UTXO set', value: formatCount(pt.utxoCount ?? 0) }
          ]}
          emptyTitle="Collecting node snapshots"
          emptyMessage="The explorer records network node counts every 5 minutes."
        />
        {#if nodeHistory.length < 3}
          <p class="box-note">
            Explorer-side P2P snapshots are recorded every 5 minutes and persisted locally; historical
            node-count curves build automatically as the explorer runs.
          </p>
        {/if}
      </div>
    </div>

    <!-- Mining & Pools Section -->
    {#if mining}
      <div class="box mt-3">
        <div class="box-title nodes-head">
          <div class="rich-title-wrap">
            <span>Mining &amp; Pools</span>
            <span class="mono tiny muted">
              {#if miningStatus?.pruned}
                pruned below #{formatCount(miningStatus.prunedBelowHeight)}
              {:else if miningStatus?.verboseUnsupported}
                verbose block RPC required
              {:else if miningStatus && !miningStatus.complete}
                indexing #{formatCount(miningStatus.syncedHeight)} / #{formatCount(miningStatus.tipHeight)} ({miningStatus.progressPct.toFixed(0)}%)
              {:else if miningSummary}
                {RANGE_LABELS[range]} window · {formatCount(miningSummary.windowBlocks)} block{miningSummary.windowBlocks === 1 ? '' : 's'}
                · maturity {formatCount(miningStatus?.coinbaseMaturity ?? 24)} blocks
              {/if}
            </span>
          </div>
          {#if miningSummary && miningSummary.windowBlocks > 0}
            <div class="mining-pills mono tiny">
              <span class="badge purple-tag">Pools {formatSharePct(miningSummary.poolSharePct)}</span>
              <span class="badge green">Solo {formatSharePct(miningSummary.soloSharePct)}</span>
              {#if miningSummary.nakamotoCoefficient > 0}
                <span class="badge" title="Minimum distinct mining entities controlling >50% of blocks in this window">
                  Nakamoto {formatCount(miningSummary.nakamotoCoefficient)}
                </span>
              {/if}
            </div>
          {/if}
        </div>

        {#if miningStatus?.pruned}
          <div class="empty-state">
            <strong>Mining &amp; pool analytics unavailable on pruned node</strong>
            <p>
              This node is pruned below block #{formatCount(miningStatus.prunedBelowHeight)}, so the explorer cannot
              replay historical coinbase outputs and pool payouts from block #1.
            </p>
          </div>
        {:else if miningStatus?.verboseUnsupported}
          <div class="empty-state">
            <strong>Verbose block decoding unavailable</strong>
            <p>
              The connected node did not return decoded transactions for <code>get_block(verbose: true)</code>.
            </p>
          </div>
        {:else if miningSummary}
          {#if miningStatus && !miningStatus.complete}
            <div class="note mb-2">
              Indexing coinbase &amp; payout history in the background:
              <strong>{formatCount(miningStatus.syncedHeight)}</strong> / <strong>{formatCount(miningStatus.tipHeight)}</strong> blocks
              ({miningStatus.progressPct.toFixed(1)}%).
            </div>
          {/if}

          <!-- Solo vs Pool stacked dominance bar -->
          {#if miningSummary.windowBlocks > 0}
            <div class="mining-split-card">
              <div class="mining-split-head mono small">
                <span>
                  <span class="swatch pool-swatch"></span>
                  <strong>Mining Pools</strong>
                  <span class="muted">
                    {formatSharePct(miningSummary.poolSharePct)} ({formatCount(miningSummary.windowPoolBlocks)} blocks)
                  </span>
                </span>
                <span>
                  <span class="swatch solo-swatch"></span>
                  <strong>Solo Miners</strong>
                  <span class="muted">
                    {formatSharePct(miningSummary.soloSharePct)} ({formatCount(miningSummary.windowSoloBlocks)} blocks)
                  </span>
                </span>
              </div>
              <div class="split-track" role="img" aria-label={`Mining pools ${formatSharePct(miningSummary.poolSharePct)} vs solo miners ${formatSharePct(miningSummary.soloSharePct)}`}>
                {#if miningSummary.poolSharePct > 0}
                  <div class="split-seg pool-seg" style={`width: ${miningSummary.poolSharePct}%`}></div>
                {/if}
                {#if miningSummary.soloSharePct > 0}
                  <div class="split-seg solo-seg" style={`width: ${miningSummary.soloSharePct}%`}></div>
                {/if}
              </div>
              <div class="mining-split-foot mono tiny muted">
                <span>
                  All-time: {formatSharePct(miningSummary.allPoolSharePct)} pools ({formatCount(miningSummary.allPoolBlocks)})
                  · {formatSharePct(100 - miningSummary.allPoolSharePct)} solo ({formatCount(miningSummary.allSoloBlocks)})
                </span>
                {#if miningSummary.windowImmatureBlocks > 0}
                  <span>
                    {formatCount(miningSummary.windowImmatureBlocks)} immature block{miningSummary.windowImmatureBlocks === 1 ? '' : 's'} (&lt;{formatCount(miningStatus?.coinbaseMaturity ?? 24)} confs)
                  </span>
                {/if}
              </div>
            </div>
          {/if}

          <!-- Mining KPI cards -->
          <div class="mining-kpi-grid mt-2">
            <div class="rich-kpi">
              <span class="label">Total Miner Treasuries</span>
              <span class="value mono">{formatXsl(miningSummary.totalTreasuryGrains)}</span>
              <span class="sub mono">
                {formatSharePct(miningSummary.totalTreasurySupplyPct)} of circulating supply
              </span>
            </div>

            <div class="rich-kpi">
              <span class="label">Pool Treasuries</span>
              <span class="value mono">{formatXsl(miningSummary.poolTreasuryGrains)}</span>
              <span class="sub mono">
                {formatXsl(miningSummary.poolMatureGrains)} mature · {formatXsl(miningSummary.poolImmatureGrains)} immature
              </span>
            </div>

            <div class="rich-kpi">
              <span class="label">Solo Miner Treasuries</span>
              <span class="value mono">{formatXsl(miningSummary.soloTreasuryGrains)}</span>
              <span class="sub mono">
                {formatXsl(miningSummary.soloMatureGrains)} mature · {formatXsl(miningSummary.soloImmatureGrains)} immature
              </span>
            </div>

            <div class="rich-kpi">
              <span class="label">Coinbase HODL Rate</span>
              <span class="value mono">{formatSharePct(miningSummary.coinbaseHodlPct)}</span>
              <span class="sub mono">
                {formatXsl(miningSummary.untouchedCoinbaseGrains)} untouched ({formatCount(miningSummary.untouchedCoinbaseUtxos)} UTXOs)
              </span>
            </div>

            <div class="rich-kpi">
              <span class="label">Detected Pool Payouts</span>
              <span class="value mono">{formatCount(miningSummary.totalPoolPayouts)} txs</span>
              <span class="sub mono">
                {formatXsl(miningSummary.totalPoolDistributedGrains)} to {formatCount(miningSummary.uniquePoolMinersPaid)} miners
              </span>
            </div>

            <div class="rich-kpi">
              <span class="label">Miner Decentralization</span>
              <span class="value mono">
                {formatCount(miningSummary.activePools)} pool{miningSummary.activePools === 1 ? '' : 's'} · {formatCount(miningSummary.activeSolo)} solo
              </span>
              <span class="sub mono">
                {#if miningSummary.medianPoolPayoutLagBlocks !== null}
                  median pool payout lag {Math.round(miningSummary.medianPoolPayoutLagBlocks)} blks
                {:else if miningSummary.medianSpendLagBlocks !== null}
                  median coinbase spend lag {Math.round(miningSummary.medianSpendLagBlocks)} blks
                {:else}
                  {formatCount(miningSummary.uniqueWindowCoinbaseAddrs)} unique coinbase addrs
                {/if}
              </span>
            </div>
          </div>

          <!-- Pool vs Solo Share Over Time Chart -->
          {#if (miningTrend?.points?.length ?? 0) >= 2}
            <div class="mining-subbox mt-3">
              <div class="subhead mb-1">
                <h3>Pool vs. Solo Block Share Over Time</h3>
                <span class="mono tiny muted">
                  bucket {formatDuration(miningTrend.bucketSeconds)} · {formatCount(miningSummary.windowBlocks)} blocks
                </span>
              </div>
              <TimeSeriesChart
                points={miningTrend.points}
                spanSeconds={miningTrend.spanSeconds}
                ariaLabel="Mining pool versus solo miner block share over time"
                yFormat={(v) => `${Math.round(v)}%`}
                height={190}
                series={[
                  {
                    key: 'poolSharePct',
                    label: 'Mining Pools (%)',
                    color: '#a78bfa',
                    area: true,
                    format: (v) => `${Number(v).toFixed(1)}%`
                  },
                  {
                    key: 'soloSharePct',
                    label: 'Solo Miners (%)',
                    color: '#83fd00',
                    dashed: true,
                    format: (v) => `${Number(v).toFixed(1)}%`
                  }
                ]}
                tooltipExtra={(pt) => [
                  { label: 'Total blocks', value: formatCount(pt.blocks ?? 0) },
                  { label: 'Pool blocks', value: formatCount(pt.poolBlocks ?? 0) },
                  { label: 'Solo blocks', value: formatCount(pt.soloBlocks ?? 0) }
                ]}
              />
            </div>
          {/if}

          <!-- Top Miners & Pools Table -->
          <div class="mining-subbox mt-3">
            <div class="subhead nodes-head">
              <div class="rich-title-wrap">
                <h3>Miners &amp; Pools ({formatCount(filteredMiners.length)})</h3>
                <span class="mono tiny muted">
                  clustered via payout behavior, change chains &amp; co-spends
                </span>
              </div>
              <div class="nodes-controls">
                <div class="mini-toggle" role="group" aria-label="Filter miners by type">
                  <button type="button" class:active={minerTypeFilter === 'all'} onclick={() => (minerTypeFilter = 'all')}>
                    All ({formatCount(miningEntities.length)})
                  </button>
                  <button type="button" class:active={minerTypeFilter === 'pool'} onclick={() => (minerTypeFilter = 'pool')}>
                    Pools ({formatCount(miningSummary.totalPools)})
                  </button>
                  <button type="button" class:active={minerTypeFilter === 'solo'} onclick={() => (minerTypeFilter = 'solo')}>
                    Solo ({formatCount(miningSummary.totalSolo)})
                  </button>
                </div>
                <div class="mini-toggle" role="group" aria-label="Sort miners">
                  <button type="button" class:active={minerSort === 'blocks'} onclick={() => (minerSort = 'blocks')}>
                    By Blocks
                  </button>
                  <button type="button" class:active={minerSort === 'treasury'} onclick={() => (minerSort = 'treasury')}>
                    By Treasury
                  </button>
                </div>
              </div>
            </div>

            {#if filteredMiners.length === 0}
              <p class="small muted mt-2">No mining entities match the selected filter.</p>
            {:else}
              <div class="table-wrap mt-2">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th class="rank-col">#</th>
                      <th>Miner / Pool</th>
                      <th class="num">Blocks ({RANGE_LABELS[range]})</th>
                      <th class="bar-cell">Share</th>
                      <th class="num">Est. Hashrate</th>
                      <th class="num">Treasury</th>
                      <th class="num">UTXOs</th>
                      <th class="num">Retained</th>
                      <th class="num">Last Block</th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each filteredMiners.slice(0, 25) as ent, idx (ent.id)}
                      <tr>
                        <td class="rank-col mono">
                          <span class="rank-num" class:top3={idx < 3}>{idx + 1}</span>
                        </td>
                        <td>
                          <div class="rich-addr-cell">
                            {#if ent.type === 'pool'}
                              <span class="badge purple-tag">{ent.label ?? 'Pool'}</span>
                            {:else}
                              <span class="badge green">Solo</span>
                            {/if}
                            <HashLink value={ent.address} kind="address" head={10} tail={8} />
                            {#if ent.rotating}
                              <span class="badge" title={`Cluster spans ${ent.addressCount} rotated addresses`}>
                                {formatCount(ent.addressCount)} addrs
                              </span>
                            {/if}
                            {#if ent.version === 2}
                              <span class="badge blue" title="M-of-N SQIsign multisig">v2</span>
                            {/if}
                          </div>
                        </td>
                        <td class="num mono" title={`${formatCount(ent.allBlocks)} blocks all-time (${formatSharePct(ent.allSharePct)})`}>
                          <strong>{formatCount(ent.windowBlocks)}</strong>
                          <span class="muted tiny"> ({formatSharePct(ent.windowSharePct)})</span>
                        </td>
                        <td class="bar-cell">
                          <div class="dist-bar">
                            <div
                              class="dist-fill"
                              class:pool-fill={ent.type === 'pool'}
                              class:solo-fill={ent.type === 'solo'}
                              style={`width: ${ent.windowSharePct > 0 ? Math.max(3, Math.min(100, (ent.windowSharePct / maxMinerShare) * 100)) : 0}%`}
                            ></div>
                          </div>
                        </td>
                        <td class="num mono">
                          {ent.estHashrate ? formatHashrate(ent.estHashrate) : '—'}
                        </td>
                        <td
                          class="num mono strong"
                          title={`Mature: ${formatXsl(ent.matureTreasuryGrains)} · Immature: ${formatXsl(ent.immatureTreasuryGrains)} · ${formatSharePct(ent.treasurySupplyPct)} of supply`}
                        >
                          {formatXsl(ent.treasuryGrains)}
                        </td>
                        <td class="num mono">{formatCount(ent.treasuryUtxos)}</td>
                        <td
                          class="num mono muted"
                          title={`Treasury / all-time mined (${formatXsl(ent.allMinedGrains)})`}
                        >
                          {formatSharePct(ent.retentionPct)}
                        </td>
                        <td class="num mono">
                          {#if ent.lastBlockHeight > 0}
                            <a class="row-link" href={withBase(`/block/${ent.lastBlockHeight}`)}>
                              #{formatCount(ent.lastBlockHeight)}
                            </a>
                          {:else}
                            <span class="muted">—</span>
                          {/if}
                        </td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}
          </div>

          <!-- Deciphered Pool Payout Transactions -->
          <div class="mining-subbox mt-3">
            <div class="subhead nodes-head">
              <div class="rich-title-wrap">
                <h3>Deciphered Mining Pool Payouts ({formatCount(miningPayouts.length)})</h3>
                <span class="mono tiny muted">
                  coinbase-funded multi-recipient batch payouts ({formatCount(miningSummary.totalPoolPayouts)} total detected)
                </span>
              </div>
            </div>

            {#if miningPayouts.length === 0}
              <p class="small muted mt-2">
                No coinbase-funded multi-miner pool payout transactions have been observed on-chain yet.
              </p>
            {:else}
              <div class="table-wrap mt-2">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Payout Transaction</th>
                      <th>Pool</th>
                      <th>Coinbase Funding</th>
                      <th class="num">Miners Paid</th>
                      <th class="num">Distributed</th>
                      <th class="num">Payout Lag</th>
                      <th class="num">Fee</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each miningPayouts as payout (payout.txid)}
                      {@const isOpen = Boolean(expandedPayouts[payout.txid])}
                      <tr>
                        <td>
                          <div class="payout-tx-cell">
                            <HashLink value={payout.txid} kind="tx" head={10} tail={8} />
                            <span class="mono tiny muted">
                              <a class="row-link" href={withBase(`/block/${payout.blockHeight}`)}>
                                #{formatCount(payout.blockHeight)}
                              </a>
                              {#if payout.timestamp}
                                · {formatAge(payout.timestamp)}
                              {/if}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div class="rich-addr-cell">
                            <span class="badge purple-tag">{payout.poolLabel}</span>
                            <span class="badge">{payout.poolRotating ? 'Rotating' : 'Static'}</span>
                          </div>
                        </td>
                        <td class="mono tiny">
                          <div>
                            <strong>{formatCount(payout.coinbaseCount)}</strong> cb{payout.coinbaseCount === 1 ? '' : 's'}
                            {#if payout.changeInputCount > 0}
                              <span class="muted"> + {formatCount(payout.changeInputCount)} change</span>
                            {/if}
                          </div>
                          {#if payout.minCoinbaseHeight !== null}
                            <div class="muted">
                              {#if payout.minCoinbaseHeight === payout.maxCoinbaseHeight}
                                from #{formatCount(payout.minCoinbaseHeight)}
                              {:else}
                                #{formatCount(payout.minCoinbaseHeight)}–#{formatCount(payout.maxCoinbaseHeight)}
                              {/if}
                            </div>
                          {/if}
                        </td>
                        <td class="num mono">
                          <strong>{formatCount(payout.minersPaid)}</strong>
                          {#if payout.changeOutputs > 0}
                            <span class="muted tiny"> (+{formatCount(payout.changeOutputs)} chg)</span>
                          {/if}
                        </td>
                        <td class="num mono" title={`Avg per miner: ${formatXsl(payout.avgPayoutGrains)}`}>
                          <strong>{formatXsl(payout.distributedGrains)}</strong>
                          <div class="tiny muted">avg {formatXsl(payout.avgPayoutGrains)}</div>
                        </td>
                        <td class="num mono">
                          {#if payout.minLagBlocks !== null}
                            {formatCount(payout.minLagBlocks)}
                            {#if payout.avgLagBlocks !== null && Math.round(payout.avgLagBlocks) !== payout.minLagBlocks}
                              <span class="muted tiny"> (avg {Math.round(payout.avgLagBlocks)})</span>
                            {/if}
                            <span class="muted tiny"> blks</span>
                          {:else}
                            —
                          {/if}
                        </td>
                        <td class="num mono muted" title={formatGrains(payout.feeGrains)}>
                          {formatXsl(payout.feeGrains)}
                        </td>
                        <td class="num">
                          <button
                            type="button"
                            class="btn sm ghost"
                            onclick={() => togglePayoutBreakdown(payout.txid)}
                          >
                            {isOpen ? 'Hide ▴' : 'Decode ▾'}
                          </button>
                        </td>
                      </tr>
                      {#if isOpen}
                        <tr class="payout-detail-row">
                          <td colspan="8">
                            <div class="payout-breakdown">
                              <div class="payout-breakdown-head mono tiny muted">
                                <span>
                                  Source coinbase blocks:
                                  {#each payout.coinbaseHeights as ch, ci}
                                    {#if ci > 0}, {/if}<a class="row-link" href={withBase(`/block/${ch}`)}>#{formatCount(ch)}</a>
                                  {/each}
                                </span>
                                <span>
                                  {formatBytes(payout.bytes)} · {formatCount(payout.recipients.length)} outputs
                                  · <a class="row-link" href={withBase(`/tx/${payout.txid}`)}>Full tx flow →</a>
                                </span>
                              </div>
                              <div class="payout-recip-grid mt-2">
                                {#each payout.recipients as r, ri}
                                  <div class="recip-row" class:is-change={r.isPoolChange}>
                                    <span class="mono tiny muted">#{ri + 1}</span>
                                    <div class="recip-addr">
                                      <HashLink value={r.address} kind="address" head={10} tail={8} />
                                      {#if r.isPoolChange}
                                        <span class="badge gold" title="Output was later co-spent alongside a coinbase in a subsequent pool payout">
                                          Pool change
                                        </span>
                                      {/if}
                                    </div>
                                    <span class="mono strong" title={formatGrains(r.amountGrains)}>
                                      {formatXsl(r.amountGrains)}
                                    </span>
                                    <span class="mono tiny muted recip-share">
                                      {r.isPoolChange ? 'change' : formatSharePct(r.sharePct)}
                                    </span>
                                  </div>
                                {/each}
                              </div>
                            </div>
                          </td>
                        </tr>
                      {/if}
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}
          </div>

          <p class="box-note">
            <strong>Pool detection heuristic:</strong> A transaction is deciphered as a mining pool payout when
            it spends one or more coinbase outputs and fans out to ≥ 3 distinct external recipient addresses.
            Rotating-address pools are clustered via co-spent inputs, change carry-over outputs across payouts,
            and shared miner recipients (≥ 2 common addresses). Newly mined immature blocks from unseen rotating
            addresses are attributed to pools once they mature and distribute.
          </p>
        {/if}
      </div>
    {/if}

    <!-- Rich List Section -->
    {#if richList}
      <div class="box mt-3">
        <div class="box-title nodes-head">
          <div class="rich-title-wrap">
            <span>Rich List</span>
            <span class="mono tiny muted">
              {#if richStatus?.pruned}
                pruned below #{formatCount(richStatus.prunedBelowHeight)}
              {:else if richStatus?.verboseUnsupported}
                verbose block RPC required
              {:else if richStatus && !richStatus.complete}
                indexing #{formatCount(richStatus.syncedHeight)} / #{formatCount(richStatus.tipHeight)} ({richStatus.progressPct.toFixed(0)}%)
              {:else if richSummary}
                top {formatCount(richEntries.length)} of {formatCount(richSummary.fundedAddresses)} funded address{richSummary.fundedAddresses === 1 ? '' : 'es'}
                · synced to #{formatCount(richStatus?.syncedHeight ?? 0)}
              {/if}
            </span>
          </div>

          {#if !richStatus?.pruned && !richStatus?.verboseUnsupported && richEntries.length > 0}
            <div class="nodes-controls">
              <div class="mini-toggle" role="group" aria-label="Filter rich list by address type">
                <button
                  type="button"
                  class:active={richTypeFilter === 'all'}
                  onclick={() => {
                    richTypeFilter = 'all';
                    richPage = 0;
                  }}
                >
                  All ({formatCount(richEntries.length)})
                </button>
                <button
                  type="button"
                  class:active={richTypeFilter === 'v1'}
                  onclick={() => {
                    richTypeFilter = 'v1';
                    richPage = 0;
                  }}
                >
                  Single-key
                </button>
                <button
                  type="button"
                  class:active={richTypeFilter === 'v2'}
                  onclick={() => {
                    richTypeFilter = 'v2';
                    richPage = 0;
                  }}
                >
                  Multisig ({formatCount(richSummary?.multisigAddresses ?? 0)})
                </button>
              </div>
              <input
                class="node-search"
                type="search"
                placeholder="Filter Bech32m or legacy…"
                value={richQuery}
                oninput={(e) => {
                  richQuery = e.currentTarget.value;
                  richPage = 0;
                }}
              />
            </div>
          {/if}
        </div>

        {#if richStatus?.pruned}
          <div class="empty-state">
            <strong>Rich list unavailable on pruned node</strong>
            <p>
              This node is pruned below block #{formatCount(richStatus.prunedBelowHeight)}, so the explorer cannot
              replay historical outputs from block #1 to compute full address balances. Connect an unpruned node
              for complete rich-list coverage.
            </p>
          </div>
        {:else if richStatus?.verboseUnsupported}
          <div class="empty-state">
            <strong>Verbose block decoding unavailable</strong>
            <p>
              The connected node did not return decoded transactions for <code>get_block(verbose: true)</code>.
              Upgrade the node build to enable rich-list indexing.
            </p>
          </div>
        {:else}
          {#if richStatus && !richStatus.complete}
            <div class="note mb-2">
              Indexing active UTXOs from genesis in the background:
              <strong>{formatCount(richStatus.syncedHeight)}</strong> / <strong>{formatCount(richStatus.tipHeight)}</strong> blocks
              ({richStatus.progressPct.toFixed(1)}%). Balances below reflect the ledger up to block #{formatCount(richStatus.syncedHeight)}.
            </div>
          {/if}

          {#if richSummary}
            <div class="rich-kpi-grid">
              <div class="rich-kpi">
                <span class="label">Funded Addresses</span>
                <span class="value mono">{formatCount(richSummary.fundedAddresses)}</span>
                <span class="sub mono">
                  {formatCount(richSummary.singleKeyAddresses)} single-key · {formatCount(richSummary.multisigAddresses)} multisig
                </span>
              </div>

              <div class="rich-kpi">
                <span class="label">Indexed Supply</span>
                <span class="value mono">{formatXsl(richSummary.circulatingSupplyGrains)}</span>
                <span class="sub mono">{formatCount(richSummary.totalUtxos)} active UTXOs</span>
              </div>

              <div class="rich-kpi">
                <span class="label">Top 10 Concentration</span>
                <span class="value mono">{formatSharePct(richSummary.top10SharePct)}</span>
                <span class="sub mono">
                  top 50: {formatSharePct(richSummary.top50SharePct)} · top 100: {formatSharePct(richSummary.top100SharePct)}
                </span>
              </div>

              <div class="rich-kpi">
                <span class="label">Median Balance</span>
                <span class="value mono">{formatXsl(richSummary.medianBalanceGrains)}</span>
                <span class="sub mono">avg {formatXsl(richSummary.avgBalanceGrains)}</span>
              </div>
            </div>
          {/if}

          {#if richTiers.length > 0 && (richSummary?.fundedAddresses ?? 0) > 0}
            <div class="rich-tiers">
              {#each richTiers as tier}
                <div class="tier-chip">
                  <div class="tier-head">
                    <span class="mono">{tier.label}</span>
                    <span class="mono muted">{formatSharePct(tier.sharePct)}</span>
                  </div>
                  <div class="tier-bar">
                    <div class="tier-fill" style={`width: ${tier.sharePct > 0 ? Math.max(3, tier.sharePct) : 0}%`}></div>
                  </div>
                  <div class="tier-sub mono tiny muted">
                    {formatCount(tier.addresses)} addr{tier.addresses === 1 ? '' : 's'} · {formatXsl(tier.balanceGrains)}
                  </div>
                </div>
              {/each}
            </div>
          {/if}

          {#if pagedRichList.length === 0}
            <div class="empty-state">
              <strong>{richEntries.length === 0 ? 'No funded addresses yet' : 'No matching addresses'}</strong>
              <p>
                {richEntries.length === 0
                  ? 'Funded addresses appear once post-genesis blocks are mined and indexed.'
                  : 'Try clearing the address filter or switching back to All.'}
              </p>
            </div>
          {:else}
            <div class="table-wrap mt-2">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="rank-col">#</th>
                    <th>Address</th>
                    <th class="num">Balance</th>
                    <th class="num">% of Supply</th>
                    <th class="bar-cell">Share</th>
                    <th class="num">UTXOs</th>
                    <th class="num">Last Output</th>
                  </tr>
                </thead>
                <tbody>
                  {#each pagedRichList as entry (entry.legacy)}
                    <tr>
                      <td class="rank-col mono">
                        <span class="rank-num" class:top3={entry.rank <= 3}>{entry.rank}</span>
                      </td>
                      <td class="rich-addr-cell">
                        <HashLink value={entry.address} kind="address" head={14} tail={10} />
                        {#if entry.version === 2}
                          <span class="badge blue" title="M-of-N SQIsign multisig">v2</span>
                        {/if}
                      </td>
                      <td class="num mono strong" title={formatGrains(entry.balanceGrains)}>
                        {formatXsl(entry.balanceGrains)}
                      </td>
                      <td class="num mono" title={`Cumulative top ${entry.rank}: ${formatSharePct(entry.cumulativePct)}`}>
                        {formatSharePct(entry.supplyPct)}
                      </td>
                      <td class="bar-cell">
                        <div class="dist-bar" title={`${formatSharePct(entry.supplyPct)} of circulating supply`}>
                          <div
                            class="dist-fill"
                            style={`width: ${Math.max(3, Math.min(100, (entry.supplyPct / maxRichShare) * 100))}%`}
                          ></div>
                        </div>
                      </td>
                      <td class="num mono">{formatCount(entry.utxoCount)}</td>
                      <td class="num mono">
                        {#if entry.lastActiveHeight > 0}
                          <a class="row-link" href={withBase(`/block/${entry.lastActiveHeight}`)}>
                            #{formatCount(entry.lastActiveHeight)}
                          </a>
                        {:else}
                          <span class="muted">—</span>
                        {/if}
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>

            {#if richTotalPages > 1}
              <div class="pagination mt-2">
                <button
                  class="btn sm"
                  type="button"
                  disabled={safeRichPage === 0}
                  onclick={() => (richPage = Math.max(0, safeRichPage - 1))}
                >
                  ← Prev
                </button>
                <span class="status mono">
                  Showing {safeRichPage * RICH_PAGE_SIZE + 1}–{Math.min(
                    (safeRichPage + 1) * RICH_PAGE_SIZE,
                    filteredRichList.length
                  )} of {formatCount(filteredRichList.length)}
                </span>
                <button
                  class="btn sm"
                  type="button"
                  disabled={safeRichPage >= richTotalPages - 1}
                  onclick={() => (richPage = Math.min(richTotalPages - 1, safeRichPage + 1))}
                >
                  Next →
                </button>
              </div>
            {/if}
          {/if}
        {/if}
      </div>
    {/if}

    <!-- Node Geography Section -->
    <div class="box mt-3">
      <div class="box-title">
        <span>Geography of Nodes</span>
        <span class="mono tiny muted">
          {#if nodesData?.crawledAt}
            crawled {formatAge(nodesData.crawledAt)} · {formatCount(nodesData.probedCount ?? 0)} probed ({nodesData.durationMs ?? 0} ms)
          {:else}
            passive P2P discovery
          {/if}
        </span>
      </div>

      <NodeWorldMap
        clusters={nodeSummary?.clusters ?? []}
        privateCount={nodeSummary?.privateCount ?? 0}
      />

      <div class="geo-split mt-3">
        <!-- Countries table -->
        <div class="geo-subbox">
          <div class="subhead">
            <h3>Countries</h3>
            <span class="mono tiny muted">
              {formatCount(nodeSummary?.countryCount ?? 0)} represented
            </span>
          </div>
          {#if (nodeSummary?.countries ?? []).length === 0}
            <p class="small muted mt-2">
              No public geolocated nodes discovered yet{nodesData?.geoEnabled === false ? ' (GeoIP disabled)' : ''}.
            </p>
          {:else}
            <div class="table-wrap mt-2">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Country</th>
                    <th class="num">Nodes</th>
                    <th class="num">Share</th>
                    <th>Distribution</th>
                  </tr>
                </thead>
                <tbody>
                  {#each nodeSummary.countries as c}
                    <tr>
                      <td>
                        <span class="flag-col">{countryFlag(c.countryCode)}</span>
                        <strong>{c.country}</strong>
                        {#if c.cities.length > 0}
                          <span class="sub">{c.cities.join(', ')}</span>
                        {/if}
                      </td>
                      <td class="num mono">
                        {formatCount(c.reachableCount)}/{formatCount(c.count)}
                      </td>
                      <td class="num mono">{c.sharePct.toFixed(1)}%</td>
                      <td class="bar-cell">
                        <div class="dist-bar">
                          <div class="dist-fill" style={`width: ${Math.max(4, c.sharePct)}%`}></div>
                        </div>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </div>

        <!-- Hosting / ASN table -->
        <div class="geo-subbox">
          <div class="subhead">
            <h3>Networks &amp; ASNs</h3>
            <span class="mono tiny muted">
              {formatCount(nodeSummary?.organizations?.length ?? 0)} providers
            </span>
          </div>
          {#if (nodeSummary?.organizations ?? []).length === 0}
            <p class="small muted mt-2">
              ASN and network provider details appear once public peers are geolocated.
            </p>
          {:else}
            <div class="table-wrap mt-2">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Network / ISP</th>
                    <th class="num">ASN</th>
                    <th class="num">Nodes</th>
                    <th class="num">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {#each nodeSummary.organizations as o}
                    <tr>
                      <td class="org-cell" title={o.org}>{o.org}</td>
                      <td class="num mono muted">{o.asn ? `AS${o.asn}` : '—'}</td>
                      <td class="num mono">{formatCount(o.reachableCount)}/{formatCount(o.count)}</td>
                      <td class="num mono">{o.sharePct.toFixed(1)}%</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </div>
      </div>
    </div>

    <!-- Discovered Nodes Table -->
    <div class="box mt-3">
      <div class="box-title nodes-head">
        <span>Discovered Nodes ({formatCount(filteredNodes.length)})</span>
        <div class="nodes-controls">
          <div class="mini-toggle" role="group" aria-label="Filter nodes">
            <button type="button" class:active={nodeFilter === 'all'} onclick={() => (nodeFilter = 'all')}>
              All ({formatCount(nodeList.length)})
            </button>
            <button type="button" class:active={nodeFilter === 'reachable'} onclick={() => (nodeFilter = 'reachable')}>
              Reachable ({formatCount(nodeSummary?.reachableCount ?? 0)})
            </button>
            <button type="button" class:active={nodeFilter === 'connected'} onclick={() => (nodeFilter = 'connected')}>
              Connected ({formatCount(nodeSummary?.connectedCount ?? 0)})
            </button>
            {#if (nodeSummary?.privateCount ?? 0) > 0}
              <button type="button" class:active={nodeFilter === 'private'} onclick={() => (nodeFilter = 'private')}>
                LAN ({formatCount(nodeSummary?.privateCount ?? 0)})
              </button>
            {/if}
          </div>
          <input
            class="node-search"
            type="search"
            placeholder="Filter IP, country, ISP…"
            bind:value={nodeQuery}
          />
        </div>
      </div>

      {#if filteredNodes.length === 0}
        <div class="empty-state">
          <strong>No matching nodes</strong>
          <p>
            {nodeList.length === 0
              ? 'No peers have been reported by the local node or DNS seeds yet.'
              : 'Try clearing the filter or search term.'}
          </p>
        </div>
      {:else}
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Address</th>
                <th>Status</th>
                <th>Location</th>
                <th>Network / ISP</th>
                <th class="num">Height</th>
                <th class="num">RTT</th>
                <th>Discovery</th>
              </tr>
            </thead>
            <tbody>
              {#each filteredNodes.slice(0, 100) as node}
                {@const st = nodeSyncStatus(node)}
                <tr>
                  <td class="mono strong">{node.addr}</td>
                  <td>
                    <span class="badge {st.cls}">{st.label}</span>
                    {#if node.connectedToLocal}
                      <span class="badge accent" title="Connected directly to explorer's node">
                        {node.direction || 'local'}
                      </span>
                    {/if}
                  </td>
                  <td>
                    {#if node.isPrivate}
                      <span class="muted">Private / LAN</span>
                    {:else if node.geo}
                      <span>
                        {countryFlag(node.geo.countryCode)}
                        {node.geo.city ? `${node.geo.city}, ` : ''}{node.geo.country}
                      </span>
                    {:else}
                      <span class="muted">—</span>
                    {/if}
                  </td>
                  <td class="org-cell" title={node.geo?.org || ''}>
                    {node.geo?.org || '—'}
                  </td>
                  <td class="num mono">
                    {node.height !== null && node.height !== undefined ? formatCount(node.height) : '—'}
                  </td>
                  <td class="num mono">
                    {node.rttMs !== null && node.rttMs !== undefined ? `${Math.round(node.rttMs)} ms` : '—'}
                  </td>
                  <td>
                    <span class="tiny mono muted">{(node.sources ?? []).join(', ') || '—'}</span>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if filteredNodes.length > 100}
          <p class="box-note">Showing first 100 of {formatCount(filteredNodes.length)} matching nodes.</p>
        {/if}
      {/if}
    </div>

    <!-- Methodology Note -->
    <p class="note mt-3">
      <strong>Explorer-only analytics:</strong> No modifications to the Scruple node software are used.
      Chain metrics (TPS, hashrate, difficulty, block size, intervals, mining fee rates, the
      mining &amp; pool breakdown, and the address rich list) are computed and cached by the
      explorer from standard node RPCs (<code>get_headers</code>, <code>get_block</code>,
      <code>info</code>, <code>mempool</code>). Node counts and geographic distribution combine the local
      node's <code>peers</code> RPC with a passive, read-only P2P crawler (<code>MSG_HELLO</code> with an
      empty listen address + <code>MSG_GET_PEERS</code>) and cached IP geolocation.
    </p>
  {/if}
</section>

<style>
  .analytics-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding-bottom: 0.9rem;
    border-bottom: 1px solid var(--line);
  }

  .controls {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .range-group {
    display: inline-flex;
    background: var(--panel);
    border: 1px solid var(--line-2);
    border-radius: var(--radius);
    overflow: hidden;
  }

  .range-btn {
    padding: 0.35rem 0.72rem;
    border: 0;
    border-right: 1px solid var(--line);
    background: transparent;
    color: var(--muted);
    font-family: var(--mono);
    font-size: 0.72rem;
    font-weight: 500;
    transition: background 120ms ease, color 120ms ease;
  }

  .range-btn:last-child {
    border-right: 0;
  }

  .range-btn:hover {
    color: var(--ink);
    background: rgba(255, 255, 255, 0.04);
  }

  .range-btn.active {
    background: var(--purple);
    color: #fff;
  }

  .sub-inline {
    font-size: 0.78rem;
    color: var(--muted);
    font-weight: 400;
  }

  .charts-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }

  .mini-toggle {
    display: inline-flex;
    background: var(--bg-2);
    border: 1px solid var(--line-2);
    border-radius: 3px;
    overflow: hidden;
  }

  .mini-toggle button {
    padding: 0.2rem 0.5rem;
    border: 0;
    border-right: 1px solid var(--line);
    background: transparent;
    color: var(--muted);
    font-family: var(--mono);
    font-size: 0.65rem;
    transition: background 120ms ease, color 120ms ease;
  }

  .mini-toggle button:last-child {
    border-right: 0;
  }

  .mini-toggle button:hover {
    color: var(--ink);
  }

  .mini-toggle button.active {
    background: var(--blue);
    color: #fff;
  }

  .box-note {
    margin-top: 0.6rem;
    font-size: 0.72rem;
    line-height: 1.5;
    color: var(--muted);
  }

  .geo-split {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
    padding-top: 0.85rem;
    border-top: 1px solid var(--line);
  }

  .geo-subbox {
    min-width: 0;
  }

  .subhead {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .flag-col {
    margin-right: 0.35rem;
  }

  .bar-cell {
    width: 110px;
  }

  .dist-bar {
    height: 8px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.06);
    overflow: hidden;
  }

  .dist-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--blue), var(--accent));
    border-radius: 2px;
  }

  .org-cell {
    max-width: 240px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .nodes-head {
    flex-wrap: wrap;
  }

  .nodes-controls {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .node-search {
    min-height: 28px;
    width: 190px;
    padding: 0.25rem 0.55rem;
    border: 1px solid var(--line-2);
    border-radius: var(--radius);
    background: var(--bg-2);
    color: var(--ink);
    font-size: 0.72rem;
    outline: none;
  }

  .node-search:focus {
    border-color: var(--accent);
  }

  .rich-title-wrap {
    display: flex;
    align-items: baseline;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .rich-kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.75rem;
    margin-bottom: 0.85rem;
  }

  .rich-kpi {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0.7rem 0.85rem;
    background: var(--bg-2);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    min-width: 0;
  }

  .rich-kpi .label {
    font-size: 0.66rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }

  .rich-kpi .value {
    font-size: 1rem;
    font-weight: 600;
    color: var(--ink);
  }

  .rich-kpi .sub {
    font-size: 0.68rem;
    color: var(--muted);
  }

  .rich-tiers {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.6rem;
    margin-bottom: 0.75rem;
  }

  .tier-chip {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    padding: 0.55rem 0.65rem;
    background: rgba(0, 0, 0, 0.16);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    min-width: 0;
  }

  .tier-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.35rem;
    font-size: 0.7rem;
    color: var(--ink);
  }

  .tier-bar {
    height: 5px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.06);
    overflow: hidden;
  }

  .tier-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--purple), var(--accent));
    border-radius: 2px;
  }

  .tier-sub {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .rank-col {
    width: 44px;
    text-align: center;
  }

  .rank-num {
    color: var(--muted);
    font-weight: 500;
  }

  .rank-num.top3 {
    color: var(--accent);
    font-weight: 700;
  }

  .rich-addr-cell {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }

  .mining-pills {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .purple-tag {
    background: var(--purple);
    color: #fff;
  }

  .mining-split-card {
    padding: 0.75rem 0.9rem;
    background: var(--bg-2);
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }

  .mining-split-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.5rem;
  }

  .swatch {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 2px;
    margin-right: 0.35rem;
    vertical-align: -1px;
  }

  .pool-swatch {
    background: var(--purple);
  }

  .solo-swatch {
    background: var(--green);
  }

  .split-track {
    display: flex;
    height: 12px;
    border-radius: 3px;
    overflow: hidden;
    background: rgba(255, 255, 255, 0.06);
  }

  .split-seg {
    height: 100%;
    transition: width 240ms ease;
  }

  .pool-seg {
    background: linear-gradient(90deg, var(--purple), #a78bfa);
  }

  .solo-seg {
    background: linear-gradient(90deg, #1b9e56, var(--green));
  }

  .mining-split-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    flex-wrap: wrap;
    margin-top: 0.45rem;
  }

  .mining-kpi-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .mining-subbox {
    padding-top: 0.9rem;
    border-top: 1px solid var(--line);
  }

  .dist-fill.pool-fill {
    background: linear-gradient(90deg, var(--purple), #a78bfa);
  }

  .dist-fill.solo-fill {
    background: linear-gradient(90deg, #1b9e56, var(--green));
  }

  .payout-tx-cell {
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
  }

  .payout-detail-row td {
    padding: 0;
    background: rgba(0, 0, 0, 0.22);
  }

  .payout-breakdown {
    padding: 0.75rem 0.95rem;
    border-top: 1px solid var(--line);
  }

  .payout-breakdown-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .payout-recip-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem 0.9rem;
  }

  .recip-row {
    display: grid;
    grid-template-columns: 28px minmax(0, 1fr) auto 58px;
    align-items: center;
    gap: 0.5rem;
    padding: 0.35rem 0.55rem;
    background: rgba(255, 255, 255, 0.025);
    border: 1px solid var(--line);
    border-radius: 3px;
    font-size: 0.74rem;
  }

  .recip-row.is-change {
    border-color: rgba(245, 197, 66, 0.35);
    background: rgba(245, 197, 66, 0.05);
  }

  .recip-addr {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }

  .recip-share {
    text-align: right;
  }

  @media (max-width: 1020px) {
    .charts-grid,
    .geo-split,
    .payout-recip-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .rich-kpi-grid,
    .mining-kpi-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .rich-tiers {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 560px) {
    .rich-kpi-grid,
    .mining-kpi-grid,
    .rich-tiers {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
