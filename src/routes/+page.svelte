<script>
  import { onMount, untrack } from 'svelte';
  import ChainVisualization from '$lib/components/ChainVisualization.svelte';
  import MempoolTable from '$lib/components/MempoolTable.svelte';
  import BlockTimeChart from '$lib/components/BlockTimeChart.svelte';
  import Age from '$lib/components/Age.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { base } from '$app/paths';
  import { live } from '$lib/live.svelte.js';
  import {
    feeTextColor,
    formatBytes,
    formatCount,
    formatDuration,
    formatFeeNumber,
    formatHashrate,
    formatMb,
    formatWork,
    formatXsl,
    MAX_BLOCK_BYTES
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();

  let dashboard = $state(untrack(() => data.dashboard));
  let error = $state(untrack(() => data.error));
  let code = $state(untrack(() => data.code));
  let refreshing = $state(false);
  let updatedAt = $state(Date.now());
  let highlightHeights = $state(new Set());

  $effect(() => {
    dashboard = data.dashboard;
    error = data.error;
    code = data.code;
  });

  const FALLBACK_POLL_MS = 30_000;
  const MEMPOOL_CAP_BYTES = 50_000_000;

  let info = $derived(dashboard?.info ?? live.info ?? null);
  let mempool = $derived(dashboard?.mempool ?? { count: 0, bytes: 0, txs: [] });
  let stats = $derived(dashboard?.stats ?? null);
  let mempoolStats = $derived(dashboard?.mempoolStats ?? null);
  let fees = $derived(dashboard?.fees ?? null);
  let feeEstimates = $derived(dashboard?.feeEstimates ?? info?.fee_estimates ?? null);
  let dsproofs = $derived(dashboard?.dsproofs ?? info?.dsproofs ?? []);
  let errors = $derived(dashboard?.errors ?? []);
  let supply = $derived(dashboard?.supply ?? null);
  let chain = $derived(dashboard?.chain ?? null);
  let recentBlocks = $derived(chain?.confirmedBlocks ?? []);
  let secondsAgo = $derived(Math.max(0, Math.round((live.now - updatedAt) / 1000)));

  let hashrateText = $derived(
    stats?.hashrate === null || stats?.hashrate === undefined
      ? '—'
      : formatHashrate(stats.hashrate)
  );
  let avgBlockTimeText = $derived(
    stats?.avgBlockTime === null || stats?.avgBlockTime === undefined
      ? '—'
      : formatDuration(stats.avgBlockTime)
  );
  let mempoolUsagePct = $derived(
    Math.min(100, Math.max(0, ((Number(mempoolStats?.bytes) || 0) / MEMPOOL_CAP_BYTES) * 100))
  );

  function sizePercent(bytes) {
    const n = Number(bytes) || 0;
    return Math.min(100, Math.max(0, (n / MAX_BLOCK_BYTES) * 100));
  }

  async function refresh() {
    if (refreshing) return;
    const prevTop = recentBlocks[0]?.height ?? null;
    refreshing = true;
    try {
      const response = await fetch(withBase('/api/dashboard'), {
        headers: { accept: 'application/json' },
        cache: 'no-store'
      });
      const body = await response.json();
      if (!response.ok) {
        error = body.error ?? 'The node did not respond.';
        code = body.code ?? 'error';
      } else {
        const nextBlocks = body?.chain?.confirmedBlocks ?? [];
        const added = new Set();
        if (prevTop !== null) {
          for (const b of nextBlocks) {
            if (Number(b.height) > Number(prevTop)) added.add(Number(b.height));
          }
        }
        dashboard = body;
        error = null;
        code = null;
        updatedAt = Date.now();
        if (body.info) live.syncInfo(body.info);
        if (added.size > 0) {
          highlightHeights = added;
          setTimeout(() => {
            highlightHeights = new Set();
          }, 3_500);
        }
      }
    } catch (err) {
      error = err?.message ?? 'Could not refresh the dashboard.';
      code = 'network';
    } finally {
      refreshing = false;
    }
  }

  // Push-driven instant refresh on any live block or mempool event
  let seenBlockSeq = untrack(() => live.blockSeq);
  let seenMempoolSeq = untrack(() => live.mempoolSeq);
  let coalesceTimer = null;

  $effect(() => {
    const bSeq = live.blockSeq;
    const mSeq = live.mempoolSeq;
    const changed = bSeq !== seenBlockSeq || mSeq !== seenMempoolSeq;
    seenBlockSeq = bSeq;
    seenMempoolSeq = mSeq;

    if (changed && document.visibilityState === 'visible') {
      if (coalesceTimer) clearTimeout(coalesceTimer);
      coalesceTimer = setTimeout(() => {
        refresh();
      }, 200);
    }
  });

  onMount(() => {
    // Low-frequency safety net in case SSE events were missed
    const refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - updatedAt > FALLBACK_POLL_MS) {
        refresh();
      }
    }, FALLBACK_POLL_MS);
    return () => {
      clearInterval(refreshTimer);
      if (coalesceTimer) clearTimeout(coalesceTimer);
    };
  });

  let isTestnet = $derived(base === '/testnet' || dashboard?.info?.network === 'testnet');
  let homeTitle = $derived(
    isTestnet
      ? 'Scruple Testnet Explorer — Live XSL Blockchain Explorer (℈)'
      : 'Scruple Explorer — Live XSL Blockchain Explorer (℈)'
  );
  let homeDescription = $derived.by(() => {
    const net = isTestnet ? 'Scruple testnet' : 'Scruple (XSL / ℈)';
    const height = dashboard?.info?.height;
    if (height != null) {
      return `Live ${net} post-quantum UTXO block explorer. Inspect blocks up to height #${formatCount(height)}, SQIsign transactions, Bech32m addresses, and the mempool in real time.`;
    }
    return `Live ${net} post-quantum UTXO block explorer. Browse blocks, SQIsign transactions, Bech32m addresses, fee rates, and the mempool in real time.`;
  });
  let homeJsonLd = $derived.by(() => {
    const origin = (data.siteOrigin || 'https://explorer.scruple.money').replace(/\/+$/, '');
    const rootUrl = `${origin}${base || '/'}`;
    return {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: isTestnet ? 'Scruple Testnet Explorer' : 'Scruple Explorer',
      url: rootUrl,
      description: homeDescription,
      publisher: {
        '@type': 'Organization',
        name: 'Scruple',
        url: 'https://scruple.money/',
        logo: `${origin}${base}/icon-512.png`
      },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${origin}${withBase('/search')}?q={search_term_string}`,
        'query-input': 'required name=search_term_string'
      }
    };
  });
</script>

<SeoHead
  title={homeTitle}
  description={homeDescription}
  path={base || '/'}
  jsonLd={homeJsonLd}
/>

<section class="container home-top">
  {#if error && !dashboard}
    <ErrorNotice
      title="Node unavailable"
      message={error}
      code={code}
      hints={[
        'Confirm the node is running and its JSON-RPC is bound to localhost.',
        'Set SCRUPLE_RPC_URL and SCRUPLE_COOKIE_FILE in the explorer .env (see .env.example).',
        'The node writes its cookie to <data-dir>/.cookie; the explorer reads it server-side.',
        'Start the node with --txindex for indexed confirmed-transaction lookups.'
      ]}
      retryHref="/"
    />
  {:else}
    {#if errors.length > 0}
      <div class="warning mb-2">Partial data: {errors.join(' ')}</div>
    {/if}
    <ChainVisualization
      chain={chain}
      info={info}
      onRefresh={refresh}
      refreshing={refreshing}
      liveStatus={live.status}
    />
    <div class="home-status">
      <span
        class="live-dot"
        class:offline={!info || live.offline}
        class:reconnecting={live.status === 'reconnecting'}
      ></span>
      <span>{!info || live.offline ? 'offline' : live.status === 'reconnecting' ? 'reconnecting' : 'live stream'}</span>
      <span class="sep">·</span>
      <span>{info?.network ?? 'unknown'}</span>
      <span class="sep">·</span>
      <span>height {info ? formatCount(info.height) : '—'}</span>
      <span class="sep">·</span>
      <span>mempool {formatCount(mempoolStats?.count ?? 0)} tx</span>
      {#if info?.electrum}
        <span class="sep">·</span>
        <span title={`Backed by ${info.electrum.server_version} (protocol ${info.electrum.protocol})`}>
          {info.data_source === 'scruple-electrum+node-rpc' ? 'scruple-electrum + node RPC' : 'scruple-electrum'}
        </span>
      {/if}
      {#if dsproofs.length > 0}
        <span class="sep">·</span>
        <span class="badge red">{formatCount(dsproofs.length)} DSProof{dsproofs.length === 1 ? '' : 's'}</span>
      {/if}
      <span class="sep">·</span>
      <span>synced {secondsAgo}s ago</span>
    </div>
  {/if}
</section>

{#if dashboard}
  <section class="container section">
    <div class="dash-columns">
      <!-- Left column: Transaction Fees + Recent Blocks -->
      <div class="dash-col">
        <div class="box">
          <div class="box-title">
            <span>Transaction Fees</span>
            <a href={withBase('/mempool')}>Mempool →</a>
          </div>
          {#if fees && !fees.empty}
            <div class="fee-grid">
              <div class="fee-cell" style={`--fee-color: ${feeTextColor(fees.low)}`}>
                <span class="fee-label">Low Priority</span>
                <span class="fee-value">{formatFeeNumber(fees.low)} <small>gr/B</small></span>
                <span class="fee-note">10th percentile</span>
              </div>
              <div class="fee-cell" style={`--fee-color: ${feeTextColor(fees.medium)}`}>
                <span class="fee-label">Medium Priority</span>
                <span class="fee-value">{formatFeeNumber(fees.medium)} <small>gr/B</small></span>
                <span class="fee-note">local median</span>
              </div>
              <div class="fee-cell" style={`--fee-color: ${feeTextColor(fees.high)}`}>
                <span class="fee-label">High Priority</span>
                <span class="fee-value">{formatFeeNumber(fees.high)} <small>gr/B</small></span>
                <span class="fee-note">90th percentile</span>
              </div>
            </div>
          {:else if feeEstimates}
            <div class="fee-grid">
              <div class="fee-cell" style={`--fee-color: ${feeTextColor(feeEstimates.slow)}`}>
                <span class="fee-label">Low Priority</span>
                <span class="fee-value">{formatFeeNumber(feeEstimates.slow)} <small>gr/B</small></span>
                <span class="fee-note">6 blocks · electrum</span>
              </div>
              <div class="fee-cell" style={`--fee-color: ${feeTextColor(feeEstimates.medium)}`}>
                <span class="fee-label">Medium Priority</span>
                <span class="fee-value">{formatFeeNumber(feeEstimates.medium)} <small>gr/B</small></span>
                <span class="fee-note">3 blocks · electrum</span>
              </div>
              <div class="fee-cell" style={`--fee-color: ${feeTextColor(feeEstimates.fast)}`}>
                <span class="fee-label">High Priority</span>
                <span class="fee-value">{formatFeeNumber(feeEstimates.fast)} <small>gr/B</small></span>
                <span class="fee-note">next block · electrum</span>
              </div>
            </div>
          {:else}
            <div class="fee-grid">
              <div class="fee-cell" style="--fee-color: var(--green)">
                <span class="fee-label">Low Priority</span>
                <span class="fee-value">1 <small>gr/B</small></span>
                <span class="fee-note">relay floor</span>
              </div>
              <div class="fee-cell" style="--fee-color: var(--green)">
                <span class="fee-label">Medium Priority</span>
                <span class="fee-value">1 <small>gr/B</small></span>
                <span class="fee-note">next block (~5m)</span>
              </div>
              <div class="fee-cell" style="--fee-color: var(--green)">
                <span class="fee-label">High Priority</span>
                <span class="fee-value">1 <small>gr/B</small></span>
                <span class="fee-note">mempool clear</span>
              </div>
            </div>
          {/if}

          <div class="mem-usage mt-2">
            <div class="mem-usage-head mono tiny">
              <span class="muted">Memory Usage</span>
              <span>{formatBytes(mempoolStats?.bytes ?? 0)} / 50 MB</span>
            </div>
            <div class="mem-bar">
              <div class="mem-bar-fill" style={`width: ${Math.max(1, mempoolUsagePct)}%`}></div>
            </div>
          </div>
        </div>

        <div class="box">
          <div class="box-title">
            <span>Recent Blocks</span>
            <a href={withBase('/blocks')}>View all →</a>
          </div>
          {#if recentBlocks.length === 0}
            <div class="empty-state"><strong>No blocks</strong><p>The node returned no recent blocks.</p></div>
          {:else}
            <div class="table-wrap">
              <table class="table recent-blocks-table">
                <thead>
                  <tr>
                    <th>Height</th>
                    <th>Mined</th>
                    <th class="num">Txs</th>
                    <th>Size</th>
                    <th class="num">Fee rate</th>
                  </tr>
                </thead>
                <tbody>
                  {#each recentBlocks.slice(0, 8) as block (block.height)}
                    <tr class:flash-new={highlightHeights.has(Number(block.height))}>
                      <td>
                        <a class="row-link strong-height" href={withBase(`/block/${block.height}`)}>
                          {formatCount(block.height)}
                        </a>
                      </td>
                      <td><Age timestamp={block.timestamp} /></td>
                      <td class="num mono">{formatCount(block.tx_count)}</td>
                      <td>
                        <div class="progress" title={`${formatMb(block.bytes)} of 1 MB`}>
                          <div class="progress-bar" style={`width: ${Math.max(1.5, sizePercent(block.bytes))}%`}></div>
                          <span class="progress-text">{formatBytes(block.bytes)}</span>
                        </div>
                      </td>
                      <td class="num mono" style={`color: ${feeTextColor(block.median_fee_rate ?? block.fee_rate)}`}>
                        {block.fee_rate === null || block.fee_rate === undefined
                          ? '—'
                          : `${formatFeeNumber(block.median_fee_rate ?? block.fee_rate)} gr/B`}
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </div>
      </div>

      <!-- Right column: Network Stats + Mempool -->
      <div class="dash-col">
        <div class="box">
          <div class="box-title">
            <span>Network</span>
            <a href={withBase('/analytics')}>Analytics →</a>
          </div>
          <div class="net-rows">
            <div class="mp-row">
              <span class="mp-label">Block height</span>
              <span class="mp-value accent">{info ? formatCount(info.height) : '—'}</span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Hashrate</span>
              <span class="mp-value">{hashrateText}</span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Avg block time</span>
              <span class="mp-value">{avgBlockTimeText} <span class="muted tiny">(5m target)</span></span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Target bits / Work</span>
              <span class="mp-value">{info?.next_target_bits ?? '—'} <span class="muted tiny">· {formatWork(stats?.latestWork)}</span></span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Peers / UTXO set</span>
              <span class="mp-value">
                {info ? formatCount(info.connected_peers) : '—'} peers
                <span class="muted tiny">· {info ? formatCount(info.utxo_count) : '—'} UTXOs</span>
              </span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Circulating supply</span>
              <span class="mp-value">{supply ? formatXsl(supply) : '—'}</span>
            </div>
          </div>
        </div>

        <div class="box">
          <div class="box-title">
            <span>Recent Mempool Transactions</span>
            <a href={withBase('/mempool')}>View all →</a>
          </div>
          <div class="mini-stats">
            <div><span>Pending</span><strong>{formatCount(mempoolStats?.count ?? 0)}</strong></div>
            <div><span>Size</span><strong>{formatBytes(mempoolStats?.bytes ?? 0)}</strong></div>
            <div><span>Total fees</span><strong>{formatXsl(mempoolStats?.totalFees ?? 0)}</strong></div>
          </div>
          <div class="mt-2">
            <MempoolTable txs={mempool?.txs ?? []} limit={6} compact />
          </div>
        </div>
      </div>
    </div>

    <div class="box mt-3">
      <div class="box-title">
        <span>Block intervals</span>
        <span class="mono tiny muted">recent headers · 5 min target</span>
      </div>
      <BlockTimeChart headers={(dashboard?.headers ?? []).filter((header) => Number(header.height) > 0)} />
    </div>
  </section>
{/if}

<style>
  .home-top {
    padding-top: 1rem;
  }

  .home-status {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
    margin-top: 0.55rem;
    padding-left: 0.15rem;
    font-family: var(--mono);
    font-size: 0.66rem;
    color: var(--muted);
  }

  .home-status .sep {
    color: var(--line-2);
  }

  .dash-columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
    align-items: start;
  }

  .dash-col {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    min-width: 0;
  }

  .strong-height {
    font-weight: 600;
  }

  .fee-cell small {
    font-size: 0.68em;
    font-weight: 400;
    color: var(--muted);
  }

  .mem-usage-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.35rem;
  }

  .mem-bar {
    height: 7px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.06);
    overflow: hidden;
  }

  .mem-bar-fill {
    height: 100%;
    background: linear-gradient(90deg, #18983b, #00ddff);
    transition: width 300ms ease;
  }

  .net-rows {
    margin: -0.25rem -1.1rem -0.85rem;
  }

  .mini-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .mini-stats div {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 0.5rem 0.6rem;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 3px;
  }

  .mini-stats span {
    font-size: 0.62rem;
    color: var(--muted);
  }

  .mini-stats strong {
    font-family: var(--mono);
    font-size: 0.78rem;
    color: var(--ink);
  }

  @media (max-width: 980px) {
    .dash-columns {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 560px) {
    .recent-blocks-table th:nth-child(5),
    .recent-blocks-table td:nth-child(5) {
      display: none;
    }
  }
</style>
