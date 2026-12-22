<script>
  import { untrack } from 'svelte';
  import Age from '$lib/components/Age.svelte';
  import Amount from '$lib/components/Amount.svelte';
  import CopyButton from '$lib/components/CopyButton.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import HashLink from '$lib/components/HashLink.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import TxCard from '$lib/components/TxCard.svelte';
  import TxInternals from '$lib/components/TxInternals.svelte';
  import { live } from '$lib/live.svelte.js';
  import { classifyPoolPayoutTx } from '$lib/analytics.js';
  import { decodeTransactionHex } from '$lib/tx-decode.js';
  import {
    feeTextColor,
    formatBytes,
    formatCount,
    formatDateTime,
    formatFeeNumber,
    formatGrains,
    formatXsl
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();

  let detail = $state(untrack(() => data.detail));
  let error = $state(untrack(() => data.error));
  let code = $state(untrack(() => data.code));
  let refreshing = $state(false);
  let showDetails = $state(true);
  let justConfirmed = $state(false);

  $effect(() => {
    detail = data.detail;
    error = data.error;
    code = data.code;
    justConfirmed = false;
  });

  let tx = $derived(detail?.tx ?? null);
  let decodedTx = $derived.by(() => {
    if (detail?.decodedTx) return detail.decodedTx;
    if (!tx?.raw_hex) return null;
    return decodeTransactionHex(tx.raw_hex, {
      network: live.info?.network ?? null,
      resolvedInputs: tx.inputs ?? [],
      expectedTxid: tx.txid,
      expectedWtxid: tx.wtxid
    });
  });
  let status = $derived(tx?.status ?? 'unknown');
  let confirmed = $derived(status === 'confirmed');
  let mempool = $derived(status === 'mempool');
  let inputs = $derived(tx?.inputs ?? []);
  let outputs = $derived(tx?.outputs ?? []);
  let summaryOnly = $derived(Boolean(tx?.summary_only));
  let poolPayout = $derived(
    tx && !summaryOnly ? classifyPoolPayoutTx(tx, { network: live.info?.network ?? null }) : null
  );

  let liveConfirmations = $derived.by(() => {
    if (!tx || !confirmed) return 0;
    const tip = Number(live.info?.height);
    if (Number.isFinite(tip) && tx.block_height !== null && tx.block_height !== undefined && tip >= Number(tx.block_height)) {
      return tip - Number(tx.block_height) + 1;
    }
    return Number(tx.confirmations ?? 0);
  });

  async function refresh() {
    if (!tx || refreshing) return;
    const wasMempool = mempool;
    refreshing = true;
    try {
      const response = await fetch(withBase(`/api/tx/${tx.txid}`), {
        headers: { accept: 'application/json' },
        cache: 'no-store'
      });
      const body = await response.json();
      if (!response.ok) {
        error = body.error ?? 'Could not refresh transaction.';
        code = body.code ?? 'error';
      } else {
        detail = body;
        error = null;
        code = null;
        if (wasMempool && body?.tx?.status === 'confirmed') {
          justConfirmed = true;
        }
      }
    } catch (err) {
      error = err?.message ?? 'Could not refresh transaction.';
      code = 'network';
    } finally {
      refreshing = false;
    }
  }

  // Live reactivity:
  // - When a new block arrives, refresh immediately if unconfirmed (to catch confirmation!)
  //   or if confirmations were still 0.
  // - When mempool changes while unconfirmed, refresh in case of replacement/confirmation.
  let seenBlockSeq = untrack(() => live.blockSeq);
  let seenMempoolSeq = untrack(() => live.mempoolSeq);

  $effect(() => {
    const bSeq = live.blockSeq;
    const mSeq = live.mempoolSeq;
    const blockChanged = bSeq !== seenBlockSeq;
    const mpChanged = mSeq !== seenMempoolSeq;
    seenBlockSeq = bSeq;
    seenMempoolSeq = mSeq;

    if (!tx || document.visibilityState !== 'visible') return;
    if (blockChanged && (mempool || !confirmed)) {
      refresh();
    } else if (mpChanged && mempool) {
      refresh();
    }
  });

  let pageTitle = $derived(
    tx ? `Transaction ${tx.txid.slice(0, 12)}… — Scruple Explorer` : 'Transaction — Scruple Explorer'
  );
  let pageDescription = $derived.by(() => {
    if (!tx) {
      return 'Inspect Scruple (XSL / ℈) post-quantum SQIsign transactions, inputs, outputs, fees, and confirmation status on Scruple Explorer.';
    }
    const state =
      confirmed && tx.block_height != null
        ? `Confirmed in block #${formatCount(tx.block_height)}`
        : mempool
          ? 'Unconfirmed in mempool'
          : 'Scruple transaction';
    const ioSummary =
      inputs.length || outputs.length
        ? ` · ${inputs.length} input${inputs.length === 1 ? '' : 's'}, ${outputs.length} output${outputs.length === 1 ? '' : 's'}`
        : '';
    const sizeSummary = tx.bytes != null ? ` · ${formatBytes(tx.bytes)}` : '';
    return `${state}${ioSummary}${sizeSummary}. View full SQIsign transaction details and UTXO flow for ${tx.txid.slice(0, 16)}… on Scruple Explorer.`;
  });
</script>

<SeoHead
  title={pageTitle}
  description={pageDescription}
  path={tx ? withBase(`/tx/${tx.txid}`) : null}
  noindex={Boolean(error && !detail)}
/>

<section class="container section">
  {#if error && !detail}
    <ErrorNotice
      title="Transaction not available"
      message={error}
      code={code}
      hints={[
        'Check the transaction ID and try again.',
        'Confirmed lookups require the node to run with --txindex; otherwise the explorer scans recent blocks.',
        'Mempool transactions are visible even when --txindex is disabled.'
      ]}
      retryHref="/mempool"
    />
  {:else if tx}
    <!-- mempool.space Transaction Title Bar -->
    <div class="mp-title-bar">
      <div class="mp-title-left">
        <h1><span class="title-kind">Transaction</span></h1>
        <div class="mp-title-hash">
          <HashLink value={tx.txid} kind="tx" full />
        </div>
      </div>

      <div class="mp-title-actions">
        {#if confirmed}
          <span class="val-pill sm green" class:flash-tx={justConfirmed}>
            Confirmed
          </span>
          {#if liveConfirmations > 0}
            <span class="val-pill sm purple">
              {formatCount(liveConfirmations)} confirmation{liveConfirmations === 1 ? '' : 's'}
            </span>
          {/if}
        {:else if mempool}
          <span class="val-pill sm red">Unconfirmed</span>
          <span class="val-pill sm gold">
            <span class="live-dot mempool-dot"></span> In Mempool
          </span>
        {:else}
          <span class="val-pill sm muted">{status}</span>
        {/if}

        {#if tx.is_coinbase}
          <span class="val-pill sm purple">Coinbase</span>
        {:else if poolPayout}
          <span class="val-pill sm purple">Pool Payout</span>
        {/if}
        {#if tx.double_spend_detected}
          <span class="val-pill sm red">Double-spend detected</span>
        {/if}
        {#if tx.lookup === 'electrum'}
          <span class="badge green" title="Served via scruple-electrum">Electrum</span>
        {/if}
        {#if tx.block_height !== null && tx.block_height !== undefined}
          <a class="btn sm" href={withBase(`/block/${tx.block_height}`)}>
            Block #{formatCount(tx.block_height)}
          </a>
        {/if}
        <button class="btn sm ghost" type="button" onclick={refresh} disabled={refreshing}>
          {refreshing ? 'Syncing…' : 'Refresh'}
        </button>
      </div>
    </div>

    {#if tx.double_spend_detected}
      <div class="warning mb-2">
        <strong>0-conf Double-Spend Proof detected:</strong> A conflicting transaction spending one of this transaction's inputs has been observed on the network. Wait for block confirmation.
      </div>
    {/if}

    {#if summaryOnly}
      <div class="warning mb-2">
        This node returned a summary rather than decoded inputs and outputs. Start the node with
        <code>--txindex</code> (or use a current node build) to see the full transaction body.
      </div>
    {/if}

    {#if mempool}
      <div class="mempool-banner mb-2">
        <span class="live-dot"></span>
        <span>
          <strong>Awaiting confirmation</strong> — watching live chain stream; this page will update automatically as soon as a block mines this transaction.
        </span>
        <a class="btn sm ghost" href={withBase('/mempool')}>View Mempool →</a>
      </div>
    {/if}

    <!-- mempool.space 2-column Transaction Overview -->
    <div class="mp-detail-box">
      <div class="mp-detail-grid">
        <div class="mp-detail-col">
          <div class="mp-row">
            <span class="mp-label">Timestamp</span>
            <span class="mp-value">
              {#if tx.timestamp}
                <span>{formatDateTime(tx.timestamp)}</span>
                <span class="muted tiny">(<Age timestamp={tx.timestamp} />)</span>
              {:else}
                <span class="muted">Pending confirmation</span>
              {/if}
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Included in block</span>
            <span class="mp-value">
              {#if tx.block_height !== null && tx.block_height !== undefined}
                <a class="row-link" href={withBase(`/block/${tx.block_height}`)}>
                  #{formatCount(tx.block_height)}
                </a>
                {#if tx.block_hash}
                  <HashLink value={tx.block_hash} kind="block" head={8} tail={8} />
                {/if}
              {:else}
                <span class="badge gold">Mempool (unconfirmed)</span>
              {/if}
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Confirmations</span>
            <span class="mp-value">
              {confirmed ? formatCount(liveConfirmations) : '0 (Unconfirmed)'}
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Size</span>
            <span class="mp-value">
              <span>{formatBytes(tx.bytes)}</span>
              {#if decodedTx?.anatomy}
                <span class="muted tiny">
                  ({formatCount(decodedTx.anatomy.bodyBytes)} B body + {formatCount(decodedTx.anatomy.authBytes)} B auth)
                </span>
              {/if}
            </span>
          </div>
          {#if tx.wtxid || decodedTx?.wtxid}
            <div class="mp-row">
              <span class="mp-label">Witness ID (wtxid)</span>
              <span class="mp-value">
                <HashLink value={tx.wtxid ?? decodedTx?.wtxid} head={10} tail={10} />
              </span>
            </div>
          {/if}
        </div>

        <div class="mp-detail-col">
          <div class="mp-row">
            <span class="mp-label">Fee</span>
            <span class="mp-value">
              {#if tx.is_coinbase}
                <span class="muted">Coinbase (no fee)</span>
              {:else if tx.fee !== null && tx.fee !== undefined}
                <span>{formatXsl(tx.fee)}</span>
                <span class="muted tiny">({formatGrains(tx.fee)})</span>
              {:else}
                <span class="muted">—</span>
              {/if}
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Fee rate</span>
            <span class="mp-value">
              {#if tx.is_coinbase || tx.fee_per_byte === null || tx.fee_per_byte === undefined}
                <span class="muted">—</span>
              {:else}
                <span style={`color: ${feeTextColor(tx.fee_per_byte)}`}>
                  {formatFeeNumber(tx.fee_per_byte)} gr/B
                </span>
              {/if}
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Input total</span>
            <span class="mp-value">
              {#if tx.is_coinbase}
                <span class="muted">New issuance</span>
              {:else}
                <Amount grains={detail?.inputTotal} />
              {/if}
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Output total</span>
            <span class="mp-value">
              <strong class="ink-strong"><Amount grains={detail?.outputTotal} /></strong>
            </span>
          </div>
          <div class="mp-row">
            <span class="mp-label">Authorization</span>
            <span class="mp-value">
              {#if tx.is_coinbase}
                <span class="muted">Block PoW (flag 0x01)</span>
              {:else if decodedTx}
                <span>
                  {formatCount(decodedTx.auth.length)} auth · {formatCount(decodedTx.anatomy.totalSignatures)} SQIsign sig{decodedTx.anatomy.totalSignatures === 1 ? '' : 's'}
                </span>
                {#if decodedTx.anatomy.hasMultisigAuth}
                  <span class="badge purple-badge">Multisig</span>
                {/if}
                {#if tx.tx_index !== null && tx.tx_index !== undefined}
                  <span class="muted tiny">(tx #{tx.tx_index})</span>
                {/if}
              {:else if tx.tx_index !== null && tx.tx_index !== undefined}
                <span>Block tx #{tx.tx_index}</span>
              {:else}
                <span class="muted">SQIsign L1</span>
              {/if}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- mempool.space Inputs & Outputs Flow Card -->
    {#if poolPayout}
      <div class="pool-payout-card mt-3">
        <div class="pool-payout-head">
          <div class="pool-payout-title">
            <span class="badge purple-badge">Mining Pool Payout</span>
            <strong>{poolPayout.pattern}</strong>
          </div>
          <a class="row-link mono tiny" href={withBase('/analytics')}>Mining Analytics →</a>
        </div>
        <div class="pool-payout-grid mono">
          <div>
            <span class="muted tiny">Funded by</span>
            <div class="val">
              {formatCount(poolPayout.coinbaseInputCount)} coinbase{poolPayout.coinbaseInputCount === 1 ? '' : 's'}
              {#if poolPayout.nonCoinbaseInputCount > 0}
                + {formatCount(poolPayout.nonCoinbaseInputCount)} change
              {/if}
            </div>
            {#if poolPayout.coinbaseHeights.length > 0}
              <div class="tiny muted">
                {#each poolPayout.coinbaseHeights.slice(0, 6) as ch, ci}
                  {#if ci > 0}, {/if}<a class="row-link" href={withBase(`/block/${ch}`)}>#{formatCount(ch)}</a>
                {/each}
                {#if poolPayout.coinbaseHeights.length > 6}
                  +{formatCount(poolPayout.coinbaseHeights.length - 6)} more
                {/if}
              </div>
            {/if}
          </div>
          <div>
            <span class="muted tiny">Miners paid</span>
            <div class="val">{formatCount(poolPayout.recipientCount)} recipients</div>
            <div class="tiny muted">total {formatXsl(poolPayout.externalOutGrains)}</div>
          </div>
          <div>
            <span class="muted tiny">Avg payout</span>
            <div class="val">{formatXsl(poolPayout.avgPayoutGrains)}</div>
            <div class="tiny muted">
              min {formatXsl(poolPayout.minPayoutGrains)} · max {formatXsl(poolPayout.maxPayoutGrains)}
            </div>
          </div>
          <div>
            <span class="muted tiny">Payout lag</span>
            <div class="val">
              {#if poolPayout.minLagBlocks !== null}
                {formatCount(poolPayout.minLagBlocks)} block{poolPayout.minLagBlocks === 1 ? '' : 's'}
              {:else}
                Pending
              {/if}
            </div>
            <div class="tiny muted">
              {#if poolPayout.avgLagBlocks !== null}
                avg {Math.round(poolPayout.avgLagBlocks)} blocks after mining
              {:else}
                awaiting confirmation
              {/if}
            </div>
          </div>
        </div>
      </div>
    {/if}

    <div class="io-section mt-3">
      <div class="io-bar">
        <div class="io-bar-left">
          <h2>Inputs &amp; Outputs</h2>
          <span class="mono small muted">
            {formatCount(tx.is_coinbase ? 0 : inputs.length)} input{inputs.length === 1 ? '' : 's'} ·
            {formatCount(outputs.length)} output{outputs.length === 1 ? '' : 's'}
          </span>
        </div>
        <button
          type="button"
          class="btn sm"
          class:primary={showDetails}
          onclick={() => (showDetails = !showDetails)}
        >
          {showDetails ? 'Hide details' : 'Details'}
        </button>
      </div>

      <TxCard
        {tx}
        showHeader={false}
        bind:showDetails
        confirmations={liveConfirmations}
      />
    </div>

    {#if mempool}
      <div class="note mt-3">
        This transaction is unconfirmed. Scruple uses Dandelion++ stem relay with an embargo
        timer, so a freshly originated transaction may take a moment to appear on other nodes.
      </div>
    {/if}

    {#if tx.merkle}
      <details class="raw mt-3">
        <summary>
          SPV Dual-Root Merkle Proof · block #{formatCount(tx.merkle.block_height)}, position #{tx.merkle.pos}, {tx.merkle.tx_branch?.length ?? 0} sibling{(tx.merkle.tx_branch?.length ?? 0) === 1 ? '' : 's'}
        </summary>
        <div class="raw-body mono tiny">
          <div><span class="muted">Witness Merkle root (wt_root):</span> {tx.merkle.wt_root}</div>
          {#if tx.merkle.tx_branch?.length > 0}
            <div class="mt-1"><span class="muted">Tx branch siblings:</span></div>
            <pre class="raw-hex mt-1">{JSON.stringify(tx.merkle.tx_branch, null, 2)}</pre>
          {:else}
            <div class="mt-1 muted">Single-transaction block (empty tx_branch; leaf hash equals tx_root).</div>
          {/if}
        </div>
      </details>
    {/if}

    {#if decodedTx}
      <TxInternals decoded={decodedTx} rawHex={tx.raw_hex} />
    {:else if tx.raw_hex}
      <details class="raw mt-3">
        <summary>Raw transaction hex · {formatBytes(tx.bytes)}</summary>
        <div class="raw-body">
          <div class="inline" style="justify-content: space-between">
            <span class="mono tiny muted">{formatCount(tx.raw_hex.length)} hex characters</span>
            <CopyButton value={tx.raw_hex} label="Copy raw transaction hex" />
          </div>
          <pre class="raw-hex mt-1">{tx.raw_hex}</pre>
        </div>
      </details>
    {/if}
  {:else}
    <div class="empty-state"><strong>No transaction data</strong><p>The node returned no transaction.</p></div>
  {/if}
</section>

<style>
  .title-kind {
    color: var(--muted);
    font-weight: 400;
  }

  .mempool-dot {
    background: #161616;
    box-shadow: none;
    animation: none;
  }

  .mempool-banner {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
    padding: 0.7rem 1rem;
    background: rgba(255, 159, 0, 0.08);
    border: 1px solid rgba(255, 159, 0, 0.35);
    border-radius: var(--radius);
    font-size: 0.8rem;
    color: var(--ink-2);
  }

  .mempool-banner > .btn {
    margin-left: auto;
  }

  .ink-strong {
    color: var(--ink);
    font-weight: 600;
  }

  .io-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .io-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .io-bar-left {
    display: flex;
    align-items: baseline;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .pool-payout-card {
    padding: 0.85rem 1rem;
    background: rgba(147, 57, 244, 0.08);
    border: 1px solid rgba(147, 57, 244, 0.35);
    border-radius: var(--radius);
  }

  .pool-payout-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.65rem;
  }

  .pool-payout-title {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
    font-size: 0.85rem;
    color: var(--ink);
  }

  .purple-badge {
    background: var(--purple);
    color: #fff;
  }

  .pool-payout-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .pool-payout-grid .val {
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--ink);
    margin-top: 0.12rem;
  }

  @media (max-width: 820px) {
    .pool-payout-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
