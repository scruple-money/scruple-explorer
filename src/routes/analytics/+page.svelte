<script>
  import { onMount, untrack } from 'svelte';
  import { replaceState } from '$app/navigation';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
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
  let health = $derived(analytics?.health ?? null);
  let mempool = $derived(analytics?.mempool ?? null);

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
  description="Live Scruple (XSL / ℈) network analytics: transactions per second, hashrate, difficulty, mining fee rates, block utilization, node count, and geographic node distribution."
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
      Chain metrics (TPS, hashrate, difficulty, block size, intervals, and mining fee rates) are computed
      and cached by the explorer from standard node RPCs (<code>get_headers</code>, <code>get_block</code>,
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

  @media (max-width: 1020px) {
    .charts-grid,
    .geo-split {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
