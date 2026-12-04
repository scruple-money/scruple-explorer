<script>
  import { onMount, untrack } from 'svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import FeeHistogram from '$lib/components/FeeHistogram.svelte';
  import MempoolTable from '$lib/components/MempoolTable.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import {
    feeStats,
    feeTextColor,
    formatBytes,
    formatCount,
    formatFeeNumber,
    formatXsl,
    mempoolStats
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();

  let mempool = $state(untrack(() => data.mempool));
  let error = $state(untrack(() => data.error));
  let code = $state(untrack(() => data.code));
  let refreshing = $state(false);
  let updatedAt = $state(Date.now());
  let now = $state(Date.now());

  $effect(() => {
    mempool = data.mempool;
    error = data.error;
    code = data.code;
  });

  let stats = $derived(mempoolStats(mempool));
  let fees = $derived(feeStats(mempool?.txs ?? []));
  let secondsAgo = $derived(Math.max(0, Math.round((now - updatedAt) / 1000)));

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      const response = await fetch(withBase('/api/mempool'), {
        headers: { accept: 'application/json' }
      });
      const body = await response.json();
      if (!response.ok) {
        error = body.error ?? 'Could not refresh the mempool.';
        code = body.code ?? 'error';
      } else {
        mempool = body;
        error = null;
        code = null;
        updatedAt = Date.now();
      }
    } catch (err) {
      error = err?.message ?? 'Could not refresh the mempool.';
      code = 'network';
    } finally {
      refreshing = false;
    }
  }

  onMount(() => {
    const refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 12_000);
    const clockTimer = setInterval(() => {
      now = Date.now();
    }, 5_000);
    return () => {
      clearInterval(refreshTimer);
      clearInterval(clockTimer);
    };
  });
  let mempoolDescription = $derived.by(() => {
    if (stats && stats.count > 0) {
      return `Live Scruple (XSL / ℈) mempool: ${formatCount(stats.count)} unconfirmed transaction${stats.count === 1 ? '' : 's'} (${formatBytes(stats.bytes)}). Inspect fee-rate distribution and FSS-RBF fee guidance.`;
    }
    return 'Inspect unconfirmed Scruple (XSL / ℈) transactions, fee-rate distribution, and FSS-RBF fee guidance in the live mempool on Scruple Explorer.';
  });
</script>

<SeoHead
  title="Mempool — Scruple Explorer"
  description={mempoolDescription}
  path={withBase('/mempool')}
/>

<section class="container section">
  <div class="page-head">
    <div>
      <h1>Mempool</h1>
      <p class="lede">
        Unconfirmed transactions currently held by this node. Fee guidance is derived from the
        local mempool, not a global estimator. Scruple relays new transactions through a
        Dandelion++ stem phase before fluff broadcast.
      </p>
    </div>
    <div class="head-meta">
      <span class="pill"><span class="live-dot" class:offline={!mempool}></span> live</span>
      <span class="mono tiny muted">auto-refresh 12s · updated {secondsAgo}s ago</span>
      <button class="btn sm" type="button" onclick={refresh} disabled={refreshing}>
        {refreshing ? 'Refreshing…' : 'Refresh'}
      </button>
    </div>
  </div>

  {#if error && !mempool}
    <ErrorNotice
      title="Mempool unavailable"
      message={error}
      code={code}
      hints={[
        'Check that the node is running and the explorer .env points at its RPC endpoint.',
        'The explorer reads the node cookie server-side; it is never exposed to the browser.'
      ]}
      retryHref="/mempool"
    />
  {:else}
    <div class="box mt-2">
      <div class="box-title">
        <span>Fee estimates</span>
        <span class="mono tiny muted">local mempool</span>
      </div>
      {#if !fees.empty}
        <div class="fee-grid">
          <div class="fee-cell" style={`--fee-color: ${feeTextColor(fees.low)}`}>
            <span class="fee-label">Low</span>
            <span class="fee-value">{formatFeeNumber(fees.low)} gr/B</span>
            <span class="fee-note">10th percentile</span>
          </div>
          <div class="fee-cell" style={`--fee-color: ${feeTextColor(fees.medium)}`}>
            <span class="fee-label">Medium</span>
            <span class="fee-value">{formatFeeNumber(fees.medium)} gr/B</span>
            <span class="fee-note">median</span>
          </div>
          <div class="fee-cell" style={`--fee-color: ${feeTextColor(fees.high)}`}>
            <span class="fee-label">High</span>
            <span class="fee-value">{formatFeeNumber(fees.high)} gr/B</span>
            <span class="fee-note">90th percentile</span>
          </div>
        </div>
        <p class="box-note">
          Percentiles from {formatCount(fees.count)} pending fee rate{fees.count === 1 ? '' : 's'}.
          Maximum observed: {formatFeeNumber(fees.max)} gr/B. Not a global estimator.
        </p>
      {:else}
        <div class="fee-grid">
          <div class="fee-cell" style="--fee-color: var(--green)">
            <span class="fee-label">Relay floor</span>
            <span class="fee-value">1 gr/B</span>
            <span class="fee-note">minimum relay rate</span>
          </div>
        </div>
        <p class="box-note">The mempool is empty, so the node's minimum relay rate applies.</p>
      {/if}
    </div>

    <div class="split mt-2">
      <div class="box">
        <div class="box-title">
          <span>Pending transactions</span>
          <span class="mono tiny muted">{formatCount(stats.count)} tx · {formatBytes(stats.bytes)}</span>
        </div>
        <div class="mini-stats">
          <div><span>Pending</span><strong>{formatCount(stats.count)}</strong></div>
          <div><span>Size</span><strong>{formatBytes(stats.bytes)}</strong></div>
          <div><span>Total fees</span><strong>{formatXsl(stats.totalFees)}</strong></div>
        </div>
        <div class="mt-2">
          <MempoolTable txs={mempool?.txs ?? []} />
        </div>
      </div>

      <div class="box">
        <div class="box-title">
          <span>Fee distribution</span>
          <span class="mono tiny muted">gr/B</span>
        </div>
        <FeeHistogram histogram={stats.histogram} />
      </div>
    </div>

    {#if stats.count === 0}
      <div class="note mt-2">
        The mempool is empty. New transactions appear here after broadcast; Dandelion++ stem
        relay and the 20-second embargo timer can delay visibility across peers.
      </div>
    {:else}
      <div class="note mt-2">
        Fee rates are expressed in grains per byte. 1 XSL = 100,000,000 grains. The node's
        default minimum relay rate is 1 grain per byte, and its mempool is capped at 50 MB.
      </div>
    {/if}
  {/if}
</section>

<style>
  .page-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1.5rem;
    flex-wrap: wrap;
  }

  .lede {
    margin-top: 0.6rem;
    max-width: 68ch;
    color: var(--muted);
    font-size: 0.85rem;
    line-height: 1.55;
  }

  .head-meta {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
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
</style>
