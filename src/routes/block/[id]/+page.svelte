<script>
  import { untrack } from 'svelte';
  import Age from '$lib/components/Age.svelte';
  import Amount from '$lib/components/Amount.svelte';
  import ChainVisualization from '$lib/components/ChainVisualization.svelte';
  import CopyButton from '$lib/components/CopyButton.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import HashLink from '$lib/components/HashLink.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import TxCard from '$lib/components/TxCard.svelte';
  import TxTable from '$lib/components/TxTable.svelte';
  import { live } from '$lib/live.svelte.js';
  import {
    feeTextColor,
    formatBytes,
    formatCount,
    formatDateTime,
    formatFeeNumber,
    formatMb,
    formatWork,
    MAX_BLOCK_BYTES
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();

  let detail = $state(untrack(() => data.detail));
  let error = $state(untrack(() => data.error));
  let code = $state(untrack(() => data.code));
  let refreshing = $state(false);

  // Transaction list controls
  const PAGE_SIZE = 25;
  let txPage = $state(0);
  let txView = $state('cards'); // 'cards' | 'table'
  let showAllDetails = $state(false);
  let txQuery = $state('');

  $effect(() => {
    detail = data.detail;
    error = data.error;
    code = data.code;
    txPage = 0;
    txQuery = '';
  });

  let block = $derived(detail?.block ?? null);
  let meta = $derived(detail?.meta ?? null);
  let ribbon = $derived(detail?.ribbon ?? null);
  let txs = $derived(block?.txs ?? []);
  let decoded = $derived(Boolean(meta?.decoded));
  let txids = $derived(block?.txids ?? []);
  let liveInfo = $derived(live.info ?? detail?.info ?? null);

  let liveConfirmations = $derived.by(() => {
    if (!meta) return 0;
    const tip = Number(live.info?.height);
    if (Number.isFinite(tip) && tip >= Number(meta.height)) {
      return tip - Number(meta.height) + 1;
    }
    return Number(meta.confirmations ?? 0);
  });

  let nextHeight = $derived.by(() => {
    if (!meta) return null;
    const tip = Number(live.info?.height);
    if (Number.isFinite(tip) && Number(meta.height) < tip) {
      return Number(meta.height) + 1;
    }
    return meta.nextHeight;
  });

  let displayFeeRate = $derived.by(() => {
    if (!meta) return 0;
    if (meta.medianFeeRate !== null && meta.medianFeeRate !== undefined) {
      return Number(meta.medianFeeRate);
    }
    if (meta.avgFeeRate !== null && meta.avgFeeRate !== undefined) {
      return Number(meta.avgFeeRate);
    }
    const size = Number(meta.size) || 0;
    const fees = Number(meta.fees) || 0;
    return size > 0 ? fees / size : 0;
  });

  let feeSpanText = $derived.by(() => {
    if (!meta || meta.minFeeRate === null || meta.minFeeRate === undefined) return null;
    if (meta.minFeeRate === meta.maxFeeRate) return `${formatFeeNumber(meta.maxFeeRate)} gr/B`;
    return `${formatFeeNumber(meta.minFeeRate)} – ${formatFeeNumber(meta.maxFeeRate)} gr/B`;
  });

  let sizePercent = $derived.by(() => {
    const n = Number(block?.bytes ?? meta?.size) || 0;
    return Math.min(100, Math.max(0, (n / MAX_BLOCK_BYTES) * 100));
  });

  let filteredTxs = $derived.by(() => {
    const q = txQuery.trim().toLowerCase();
    if (!q) return txs;
    return txs.filter((tx) => {
      if (tx.txid?.toLowerCase().includes(q)) return true;
      if (tx.outputs?.some((o) => o.address?.toLowerCase().includes(q))) return true;
      if (tx.inputs?.some((i) => i.address?.toLowerCase().includes(q))) return true;
      return false;
    });
  });

  let totalPages = $derived(Math.max(1, Math.ceil(filteredTxs.length / PAGE_SIZE)));
  let safePage = $derived(Math.min(txPage, totalPages - 1));
  let pagedTxs = $derived(
    filteredTxs.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)
  );

  async function refresh() {
    if (!meta || refreshing) return;
    refreshing = true;
    try {
      const response = await fetch(withBase(`/api/block/${meta.height}`), {
        headers: { accept: 'application/json' },
        cache: 'no-store'
      });
      const body = await response.json();
      if (!response.ok) {
        error = body.error ?? 'Could not refresh block.';
        code = body.code ?? 'error';
      } else {
        detail = body;
        error = null;
        code = null;
        if (body.info) live.syncInfo(body.info);
      }
    } catch (err) {
      error = err?.message ?? 'Could not refresh block.';
      code = 'network';
    } finally {
      refreshing = false;
    }
  }

  // React automatically when new blocks arrive so ribbon, nextHeight, and confirmations stay live.
  let seenBlockSeq = untrack(() => live.blockSeq);
  $effect(() => {
    const seq = live.blockSeq;
    if (seq !== seenBlockSeq) {
      seenBlockSeq = seq;
      if (meta && document.visibilityState === 'visible') {
        refresh();
      }
    }
  });

  let pageTitle = $derived(
    meta ? `Block #${formatCount(meta.height)} — Scruple Explorer` : 'Block — Scruple Explorer'
  );
  let pageDescription = $derived.by(() => {
    if (meta && block) {
      return `Scruple block #${formatCount(meta.height)} (${block.tx_count} tx, ${formatBytes(meta.size)}): inspect transactions, 1 XSL coinbase reward, SQIsign authorisations, and header metadata on Scruple Explorer.`;
    }
    return 'Inspect block headers, transactions, RandomX proof of work, and SQIsign authorisations on the Scruple (XSL / ℈) post-quantum UTXO blockchain.';
  });
</script>

<SeoHead
  title={pageTitle}
  description={pageDescription}
  path={meta ? withBase(`/block/${meta.height}`) : null}
  noindex={Boolean(error)}
/>

{#if ribbon && meta}
  <section class="container ribbon-wrap">
    <ChainVisualization
      chain={ribbon}
      info={liveInfo}
      selectedHeight={meta.height}
      compact
      liveStatus={live.status}
    />
  </section>
{/if}

<section class="container section">
  {#if error && !detail}
    <ErrorNotice
      title="Block not available"
      message={error}
      code={code}
      hints={[
        'Check the block height or hash and try again.',
        'Pruned nodes cannot return raw block bodies below their prune height.',
        'The explorer .env must point at a running node RPC endpoint.'
      ]}
      retryHref="/blocks"
    />
  {:else if detail && block && meta}
    <div class="mp-title-bar">
      <div class="mp-title-left">
        <h1>
          <span class="title-kind">Block</span>
          <span class="accent mono">#{formatCount(meta.height)}</span>
        </h1>
        <div class="nav-arrows" role="group" aria-label="Adjacent blocks">
          {#if meta.prevHeight !== null}
            <a
              class="arrow-btn"
              href={withBase(`/block/${meta.prevHeight}`)}
              title={`Previous block #${formatCount(meta.prevHeight)}`}
              aria-label={`Previous block #${formatCount(meta.prevHeight)}`}
            >‹</a>
          {:else}
            <span class="arrow-btn disabled" aria-disabled="true">‹</span>
          {/if}
          {#if nextHeight !== null}
            <a
              class="arrow-btn"
              href={withBase(`/block/${nextHeight}`)}
              title={`Next block #${formatCount(nextHeight)}`}
              aria-label={`Next block #${formatCount(nextHeight)}`}
            >›</a>
          {:else}
            <span class="arrow-btn disabled" aria-disabled="true" title="Latest block">›</span>
          {/if}
        </div>
        {#if meta.height === 0}
          <span class="badge purple-tag">Genesis</span>
        {/if}
      </div>

      <div class="mp-title-actions">
        <span class="val-pill sm green">Confirmed</span>
        {#if liveConfirmations > 0}
          <span class="val-pill sm purple">
            {formatCount(liveConfirmations)} confirmation{liveConfirmations === 1 ? '' : 's'}
          </span>
        {/if}
        <button class="btn sm ghost" type="button" onclick={refresh} disabled={refreshing}>
          {refreshing ? 'Syncing…' : 'Refresh'}
        </button>
      </div>
    </div>

    <!-- mempool.space 2-column Block Header summary -->
    <div class="mp-detail-box">
      <div class="detail-head">
        <span class="detail-title">Block header</span>
        <span class="mono tiny muted">85-byte canonical header · {formatCount(block.tx_count)} transaction{block.tx_count === 1 ? '' : 's'}</span>
      </div>
      <div class="mp-detail-grid">
        <div class="mp-detail-col">
          <div class="mp-row">
            <span class="mp-label">Hash</span>
            <span class="mp-value">
              <HashLink value={block.hash} kind="block" head={10} tail={10} />
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Timestamp</span>
            <span class="mp-value">
              <span>{formatDateTime(block.timestamp)}</span>
              <span class="muted tiny">(<Age timestamp={block.timestamp} />)</span>
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Size</span>
            <span class="mp-value">
              <span>{formatBytes(block.bytes)}</span>
              <span class="size-meter" title={`${formatMb(block.bytes)} of 1 MB (${sizePercent.toFixed(2)}%)`}>
                <span class="size-meter-fill" style={`width: ${Math.max(2, sizePercent)}%`}></span>
              </span>
              <span class="muted tiny">{sizePercent.toFixed(1)}%</span>
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Target bits</span>
            <span class="mp-value">{block.target_bits}</span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Nonce</span>
            <span class="mp-value">{formatCount(block.nonce)}</span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Merkle root</span>
            <span class="mp-value">
              <HashLink value={block.merkle_root} head={10} tail={10} />
            </span>
          </div>
        </div>

        <div class="mp-detail-col">
          <div class="mp-row">
            <span class="mp-label">Median fee rate</span>
            <span class="mp-value">
              <span style={`color: ${feeTextColor(displayFeeRate)}`}>
                ~{formatFeeNumber(displayFeeRate)} gr/B
              </span>
              {#if feeSpanText}
                <span class="muted tiny">({feeSpanText})</span>
              {/if}
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Total fees</span>
            <span class="mp-value"><Amount grains={meta.fees} /></span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Subsidy + fees</span>
            <span class="mp-value">
              <strong class="ink-strong"><Amount grains={meta.rewardTotal ?? meta.coinbaseValue} /></strong>
              <span class="muted tiny">(<Amount grains={meta.subsidy} /> subsidy)</span>
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Miner</span>
            <span class="mp-value">
              {#if meta.miner}
                <span class="miner-pill">
                  <HashLink value={meta.miner} kind="address" head={8} tail={8} />
                </span>
              {:else}
                <span class="muted">—</span>
              {/if}
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Difficulty / Work</span>
            <span class="mp-value">{formatWork(meta.work)}</span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Previous block</span>
            <span class="mp-value">
              {#if meta.height === 0}
                <HashLink value={block.prev_hash} head={10} tail={10} />
                <span class="tiny muted">genesis anchor</span>
              {:else}
                <HashLink value={block.prev_hash} kind="block" head={10} tail={10} />
              {/if}
            </span>
          </div>
        </div>
      </div>
    </div>

    {#if meta.height === 0}
      <div class="note mt-2">
        Genesis block: its coinbase subsidy is an unspendable burn output to the genesis anchor
        commitment. It is not inserted into the active UTXO set.
      </div>
    {/if}

    <!-- Transactions section (mempool.space TxCard list!) -->
    <div class="txs-section mt-3">
      <div class="txs-bar">
        <div class="txs-bar-left">
          <h2>Transactions</h2>
          <span class="mono small muted">{formatCount(block.tx_count)} total</span>
        </div>

        {#if decoded}
          <div class="txs-bar-controls">
            {#if txs.length > 5}
              <input
                class="tx-filter"
                type="search"
                placeholder="Filter txid or address…"
                bind:value={txQuery}
                oninput={() => (txPage = 0)}
              />
            {/if}
            {#if txView === 'cards'}
              <button
                type="button"
                class="btn sm ghost"
                class:active-btn={showAllDetails}
                onclick={() => (showAllDetails = !showAllDetails)}
              >
                {showAllDetails ? 'Hide details' : 'Details'}
              </button>
            {/if}
            <div class="view-toggle" role="group" aria-label="Transaction view mode">
              <button
                type="button"
                class:active={txView === 'cards'}
                onclick={() => (txView = 'cards')}
              >Cards</button>
              <button
                type="button"
                class:active={txView === 'table'}
                onclick={() => (txView = 'table')}
              >Table</button>
            </div>
          </div>
        {/if}
      </div>

      {#if decoded}
        {#if pagedTxs.length === 0}
          <div class="box">
            <div class="empty-state">
              <strong>No matching transactions</strong>
              <p>Try clearing the transaction filter.</p>
            </div>
          </div>
        {:else if txView === 'cards'}
          <div class="tx-cards-stack">
            {#each pagedTxs as tx, i (tx.txid)}
              <TxCard
                {tx}
                confirmations={liveConfirmations}
                showDetails={showAllDetails}
                index={safePage * PAGE_SIZE + i}
              />
            {/each}
          </div>
        {:else}
          <div class="box">
            <TxTable txs={pagedTxs} />
          </div>
        {/if}

        {#if totalPages > 1}
          <div class="pagination mt-2">
            <button
              class="btn sm"
              type="button"
              disabled={safePage === 0}
              onclick={() => (txPage = Math.max(0, safePage - 1))}
            >← Prev</button>
            <span class="status mono">
              Page {safePage + 1} of {totalPages} · showing {safePage * PAGE_SIZE + 1}–{Math.min(
                filteredTxs.length,
                (safePage + 1) * PAGE_SIZE
              )} of {formatCount(filteredTxs.length)}
            </span>
            <button
              class="btn sm"
              type="button"
              disabled={safePage >= totalPages - 1}
              onclick={() => (txPage = Math.min(totalPages - 1, safePage + 1))}
            >Next →</button>
          </div>
        {/if}
      {:else if block.header_only}
        <div class="box">
          <div class="empty-state">
            <strong>Header-only view (Electrum-only mode)</strong>
            <p>
              Block header verified via <code>scruple-electrum</code>. Configure
              <code>SCRUPLE_RPC_URL</code> alongside <code>SCRUPLE_ELECTRUM_URL</code> to inspect full decoded block bodies.
            </p>
          </div>
        </div>
      {:else}
        <div class="box">
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th class="num">Index</th>
                  <th>Transaction ID</th>
                </tr>
              </thead>
              <tbody>
                {#each txids as txid, index}
                  <tr>
                    <td class="num">{index}</td>
                    <td><HashLink value={txid} kind="tx" full /></td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      {/if}
    </div>

    {#if block.raw_hex}
      <details class="raw mt-3">
        <summary>Raw block hex · {formatBytes(block.bytes)}</summary>
        <div class="raw-body">
          <div class="inline" style="justify-content: space-between">
            <span class="mono tiny muted">{formatCount(block.raw_hex.length)} hex characters</span>
            <CopyButton value={block.raw_hex} label="Copy raw block hex" />
          </div>
          <pre class="raw-hex mt-1">{block.raw_hex}</pre>
        </div>
      </details>
    {/if}
  {:else}
    <div class="empty-state"><strong>No block data</strong><p>The node returned no block.</p></div>
  {/if}
</section>

<style>
  .ribbon-wrap {
    padding-top: 0.85rem;
  }

  .title-kind {
    color: var(--muted);
    font-weight: 400;
  }

  .nav-arrows {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
  }

  .arrow-btn {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 4px;
    background: var(--panel);
    border: 1px solid var(--line-2);
    color: var(--ink);
    font-size: 1.15rem;
    line-height: 1;
    text-decoration: none;
    transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
  }

  .arrow-btn:hover:not(.disabled) {
    background: var(--panel-3);
    border-color: var(--accent);
    color: var(--accent);
    text-decoration: none;
  }

  .arrow-btn.disabled {
    opacity: 0.35;
    cursor: default;
  }

  .purple-tag {
    background: var(--purple);
    color: #fff;
  }

  .detail-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 0.72rem 1.1rem;
    border-bottom: 1px solid var(--line);
    background: rgba(0, 0, 0, 0.2);
  }

  .detail-title {
    font-size: 0.92rem;
    font-weight: 500;
    color: var(--ink);
  }

  .ink-strong {
    color: var(--ink);
    font-weight: 600;
  }

  .size-meter {
    display: inline-block;
    width: 72px;
    height: 8px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
    vertical-align: middle;
  }

  .size-meter-fill {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, #1c6fb8, #00ddff);
  }

  .miner-pill {
    display: inline-flex;
    align-items: center;
    padding: 0.14rem 0.45rem;
    border-radius: 4px;
    background: rgba(98, 37, 178, 0.22);
    border: 1px solid rgba(147, 57, 244, 0.35);
  }

  .txs-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .txs-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .txs-bar-left {
    display: flex;
    align-items: baseline;
    gap: 0.65rem;
  }

  .txs-bar-controls {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .tx-filter {
    min-height: 28px;
    width: 210px;
    padding: 0.2rem 0.6rem;
    border: 1px solid var(--line-2);
    border-radius: 4px;
    background: var(--panel-2);
    color: var(--ink);
    font-size: 0.74rem;
    outline: none;
  }

  .tx-filter:focus {
    border-color: var(--accent);
  }

  .active-btn {
    background: var(--blue);
    border-color: var(--blue);
    color: #fff;
  }

  .view-toggle {
    display: inline-flex;
    border: 1px solid var(--line-2);
    border-radius: 4px;
    overflow: hidden;
    background: var(--panel-2);
  }

  .view-toggle button {
    border: 0;
    background: transparent;
    color: var(--muted);
    padding: 0.25rem 0.6rem;
    font-size: 0.72rem;
    font-weight: 500;
  }

  .view-toggle button.active {
    background: var(--purple);
    color: #fff;
  }

  .tx-cards-stack {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }
</style>
