<script>
  import { onMount, untrack } from 'svelte';
  import ChainVisualization from '$lib/components/ChainVisualization.svelte';
  import MempoolTable from '$lib/components/MempoolTable.svelte';
  import BlockTimeChart from '$lib/components/BlockTimeChart.svelte';
  import Age from '$lib/components/Age.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { base } from '$app/paths';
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
  let now = $state(Date.now());

  $effect(() => {
    dashboard = data.dashboard;
    error = data.error;
    code = data.code;
  });

  const REFRESH_MS = 15_000;

  let info = $derived(dashboard?.info ?? null);
  let mempool = $derived(dashboard?.mempool ?? { count: 0, bytes: 0, txs: [] });
  let stats = $derived(dashboard?.stats ?? null);
  let mempoolStats = $derived(dashboard?.mempoolStats ?? null);
  let fees = $derived(dashboard?.fees ?? null);
  let errors = $derived(dashboard?.errors ?? []);
  let supply = $derived(dashboard?.supply ?? null);
  let chain = $derived(dashboard?.chain ?? null);
  let recentBlocks = $derived(chain?.confirmedBlocks ?? []);
  let secondsAgo = $derived(Math.max(0, Math.round((now - updatedAt) / 1000)));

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

  function sizePercent(bytes) {
    const n = Number(bytes) || 0;
    return Math.min(100, Math.max(0, (n / MAX_BLOCK_BYTES) * 100));
  }

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      const response = await fetch(withBase('/api/dashboard'), {
        headers: { accept: 'application/json' }
      });
      const body = await response.json();
      if (!response.ok) {
        error = body.error ?? 'The node did not respond.';
        code = body.code ?? 'error';
      } else {
        dashboard = body;
        error = null;
        code = null;
        updatedAt = Date.now();
      }
    } catch (err) {
      error = err?.message ?? 'Could not refresh the dashboard.';
      code = 'network';
    } finally {
      refreshing = false;
    }
  }

  onMount(() => {
    const refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, REFRESH_MS);
    const clockTimer = setInterval(() => {
      now = Date.now();
    }, 5_000);
    return () => {
      clearInterval(refreshTimer);
      clearInterval(clockTimer);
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
    />
    <div class="home-status">
      <span class="live-dot" class:offline={!info}></span>
      <span>{info ? 'live' : 'offline'}</span>
      <span class="sep">·</span>
      <span>{info?.network ?? 'unknown'}</span>
      <span class="sep">·</span>
      <span>height {info ? formatCount(info.height) : '—'}</span>
      <span class="sep">·</span>
      <span>mempool {formatCount(mempoolStats?.count ?? 0)} tx</span>
      <span class="sep">·</span>
      <span>auto-refresh {REFRESH_MS / 1000}s · updated {secondsAgo}s ago</span>
    </div>
  {/if}
</section>

{#if dashboard}
  <section class="container section">
    <div class="dash-grid">
      <div class="box">
        <div class="box-title">
          <span>Transaction Fees</span>
          <a href={withBase('/mempool')}>Mempool →</a>
        </div>
        {#if fees && !fees.empty}
          <div class="fee-grid">
            <div class="fee-cell" style={`--fee-color: ${feeTextColor(fees.low)}`}>
              <span class="fee-label">Low</span>
              <span class="fee-value">{formatFeeNumber(fees.low)} gr/B</span>
              <span class="fee-note">10th percentile</span>
            </div>
            <div class="fee-cell" style={`--fee-color: ${feeTextColor(fees.medium)}`}>
              <span class="fee-label">Medium</span>
              <span class="fee-value">{formatFeeNumber(fees.medium)} gr/B</span>
              <span class="fee-note">median of local mempool</span>
            </div>
            <div class="fee-cell" style={`--fee-color: ${feeTextColor(fees.high)}`}>
              <span class="fee-label">High</span>
              <span class="fee-value">{formatFeeNumber(fees.high)} gr/B</span>
              <span class="fee-note">90th percentile</span>
            </div>
          </div>
          <p class="box-note">
            Derived from {formatCount(fees.count)} pending transaction{fees.count === 1 ? '' : 's'}
            held by this node. Not a global fee estimator.
          </p>
        {:else}
          <div class="fee-grid">
            <div class="fee-cell" style="--fee-color: var(--green)">
              <span class="fee-label">Relay floor</span>
              <span class="fee-value">1 gr/B</span>
              <span class="fee-note">minimum relay rate</span>
            </div>
          </div>
          <p class="box-note">The mempool is empty. The node's minimum relay rate applies.</p>
        {/if}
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
                {#each recentBlocks.slice(0, 8) as block}
                  <tr>
                    <td><a class="row-link" href={withBase(`/block/${block.height}`)}>{formatCount(block.height)}</a></td>
                    <td><Age timestamp={block.timestamp} /></td>
                    <td class="num">{formatCount(block.tx_count)}</td>
                    <td>
                      <div class="progress" title={`${formatMb(block.bytes)} of 1 MB`}>
                        <div class="progress-bar" style={`width: ${sizePercent(block.bytes)}%`}></div>
                        <span class="progress-text">{formatBytes(block.bytes)}</span>
                      </div>
                    </td>
                    <td class="num mono" style={`color: ${feeTextColor(block.fee_rate)}`}>
                      {block.fee_rate === null || block.fee_rate === undefined
                        ? '—'
                        : `${formatFeeNumber(block.fee_rate)} gr/B`}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
      </div>

      <div class="box">
        <div class="box-title">
          <span>Mempool</span>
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

      <div class="box">
        <div class="box-title">
          <span>Network</span>
          <a href={withBase('/analytics')}>Analytics →</a>
        </div>
        <dl class="kv-grid">
          <div class="kv"><dt>Block height</dt><dd>{info ? formatCount(info.height) : '—'}</dd></div>
          <div class="kv"><dt>Hashrate</dt><dd>{hashrateText}</dd></div>
          <div class="kv"><dt>Avg block time</dt><dd>{avgBlockTimeText}</dd></div>
          <div class="kv"><dt>Target bits</dt><dd>{info?.next_target_bits ?? '—'}</dd></div>
          <div class="kv"><dt>Peers</dt><dd>{info ? formatCount(info.connected_peers) : '—'}</dd></div>
          <div class="kv"><dt>UTXO set</dt><dd>{info ? formatCount(info.utxo_count) : '—'}</dd></div>
          <div class="kv"><dt>Circulating supply</dt><dd>{supply ? formatXsl(supply) : '—'}</dd></div>
          <div class="kv"><dt>Latest work</dt><dd>{formatWork(stats?.latestWork)}</dd></div>
        </dl>
        <p class="box-note">
          Data is read through a server-side RPC proxy. The node cookie never reaches the browser.
        </p>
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
    margin-top: 0.6rem;
    padding-left: 0.15rem;
    font-family: var(--mono);
    font-size: 0.64rem;
    color: var(--muted);
  }

  .home-status .sep {
    color: var(--line-2);
  }

  .dash-grid {
    column-count: 2;
    column-gap: 1rem;
  }

  .dash-grid > .box {
    display: inline-block;
    width: 100%;
    margin: 0 0 1rem;
    break-inside: avoid;
    vertical-align: top;
  }

  .box-note {
    margin-top: 0.65rem;
    font-size: 0.72rem;
    line-height: 1.5;
    color: var(--muted);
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
    .dash-grid {
      column-count: 1;
    }
  }

  @media (max-width: 560px) {
    .recent-blocks-table th:nth-child(5),
    .recent-blocks-table td:nth-child(5) {
      display: none;
    }
  }
</style>
