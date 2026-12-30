<script>
  import { untrack } from 'svelte';
  import AddressQr from '$lib/components/AddressQr.svelte';
  import Age from '$lib/components/Age.svelte';
  import Amount from '$lib/components/Amount.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import HashLink from '$lib/components/HashLink.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import TxCard from '$lib/components/TxCard.svelte';
  import { live } from '$lib/live.svelte.js';
  import {
    asBigInt,
    formatCount,
    formatDateTime,
    formatGrains,
    formatXsl,
    shortAddress
  } from '$lib/format.js';
  import { classifyAddressHistoryDirection } from '$lib/address.js';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();

  let address = $state(untrack(() => data.address));
  let error = $state(untrack(() => data.error));
  let code = $state(untrack(() => data.code));
  let refreshing = $state(false);
  let filter = $state('all'); // 'all' | 'in' | 'out' | 'pending'
  let pageNum = $state(0);
  const PAGE_SIZE = 25;

  // Lazy-expanded full transaction flows inside address history cards
  let expandedTxs = $state({});
  let loadingTxs = $state({});
  let newTxids = $state(new Set());

  $effect(() => {
    address = data.address;
    error = data.error;
    code = data.code;
    filter = 'all';
    pageNum = 0;
    expandedTxs = {};
    loadingTxs = {};
    newTxids = new Set();
  });

  let history = $derived(address?.history ?? []);
  let utxos = $derived(address?.utxos ?? []);
  let pendingOutputs = $derived(address?.pendingOutputs ?? []);
  let pendingEntries = $derived(history.filter((entry) => entry.block_height == null));
  let pendingBalance = $derived(asBigInt(address?.pendingBalance) ?? 0n);
  let projectedBalance = $derived(
    asBigInt(address?.projectedBalance) ??
      asBigInt(address?.totalBalance) ??
      asBigInt(address?.balance) ??
      0n
  );
  let pendingReceived = $derived(asBigInt(address?.pendingReceived) ?? 0n);
  let pendingSent = $derived(asBigInt(address?.pendingSent) ?? 0n);

  let filteredHistory = $derived.by(() => {
    if (filter === 'all') return history;
    if (filter === 'pending') return history.filter((e) => e.block_height == null);
    if (filter === 'in') {
      return history.filter((e) => {
        const dir = classifyAddressHistoryDirection(e);
        return dir === 'received' || dir === 'mined';
      });
    }
    if (filter === 'out') {
      return history.filter((e) => {
        const dir = classifyAddressHistoryDirection(e);
        return dir === 'sent' || dir === 'self';
      });
    }
    return history;
  });

  let totalPages = $derived(Math.max(1, Math.ceil(filteredHistory.length / PAGE_SIZE)));
  let safePage = $derived(Math.min(pageNum, totalPages - 1));
  let pagedHistory = $derived(
    filteredHistory.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)
  );

  function liveConfs(entry) {
    if (entry.block_height === null || entry.block_height === undefined) return 0;
    const tip = Number(live.info?.height);
    if (Number.isFinite(tip) && tip >= Number(entry.block_height)) {
      return tip - Number(entry.block_height) + 1;
    }
    return Number(entry.confirmations ?? 0);
  }

  function directionLabel(entry) {
    const dir = classifyAddressHistoryDirection(entry);
    if (dir === 'mined') return 'Mined';
    if (dir === 'received') return 'Received';
    if (dir === 'sent') return 'Sent';
    if (dir === 'self') return 'Self';
    return dir ?? 'Tx';
  }

  function directionClass(entry) {
    const dir = classifyAddressHistoryDirection(entry);
    if (dir === 'received' || dir === 'mined') return 'green';
    if (dir === 'sent') return 'red';
    if (dir === 'self') return 'blue';
    return 'dim';
  }

  async function toggleExpandTx(txid) {
    if (expandedTxs[txid]) {
      const next = { ...expandedTxs };
      delete next[txid];
      expandedTxs = next;
      return;
    }
    if (loadingTxs[txid]) return;
    loadingTxs = { ...loadingTxs, [txid]: true };
    try {
      const res = await fetch(withBase(`/api/tx/${txid}`), {
        headers: { accept: 'application/json' }
      });
      const body = await res.json();
      if (res.ok && body?.tx) {
        expandedTxs = { ...expandedTxs, [txid]: body.tx };
      } else {
        expandedTxs = { ...expandedTxs, [txid]: { error: body?.error ?? 'Could not load transaction.' } };
      }
    } catch (err) {
      expandedTxs = { ...expandedTxs, [txid]: { error: err?.message ?? 'Network error.' } };
    } finally {
      const nextLoad = { ...loadingTxs };
      delete nextLoad[txid];
      loadingTxs = nextLoad;
    }
  }

  async function refresh() {
    if (!address?.address || refreshing) return;
    const prevIds = new Set(history.map((h) => h.txid));
    refreshing = true;
    try {
      const response = await fetch(
        withBase(`/api/address/${encodeURIComponent(address.address)}`),
        { headers: { accept: 'application/json' }, cache: 'no-store' }
      );
      const body = await response.json();
      if (!response.ok) {
        error = body.error ?? 'Could not refresh address.';
        code = body.code ?? 'error';
      } else {
        const added = new Set();
        for (const entry of body.history ?? []) {
          if (!prevIds.has(entry.txid)) added.add(entry.txid);
        }
        address = body;
        error = null;
        code = null;
        if (added.size > 0) {
          newTxids = added;
          setTimeout(() => {
            newTxids = new Set();
          }, 4_000);
        }
      }
    } catch (err) {
      error = err?.message ?? 'Could not refresh address.';
      code = 'network';
    } finally {
      refreshing = false;
    }
  }

  // Live reactivity: refresh address data smoothly on new blocks or mempool changes
  let seenBlockSeq = untrack(() => live.blockSeq);
  let seenMempoolSeq = untrack(() => live.mempoolSeq);
  let debounceTimer = null;

  $effect(() => {
    const bSeq = live.blockSeq;
    const mSeq = live.mempoolSeq;
    const changed = bSeq !== seenBlockSeq || mSeq !== seenMempoolSeq;
    seenBlockSeq = bSeq;
    seenMempoolSeq = mSeq;

    if (changed && address && document.visibilityState === 'visible') {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        refresh();
      }, 350);
    }
  });

  let immatureNonZero = $derived((asBigInt(address?.immature) ?? 0n) > 0n);

  let pageTitle = $derived(
    address ? `Address ${shortAddress(address.address)} — Scruple Explorer` : 'Address — Scruple Explorer'
  );
  let pageDescription = $derived.by(() => {
    if (!address) {
      return 'Inspect Scruple (XSL / ℈) Bech32m addresses, balances, UTXOs, and transaction history on Scruple Explorer.';
    }
    const kind = address.version === 2 ? 'M-of-N SQIsign multisig' : 'single-key SQIsign';
    const bal = address.balance != null ? ` · Balance ${formatXsl(address.balance)}` : '';
    return `Scruple ${kind} address ${shortAddress(address.address)}${bal} · ${formatCount(utxos.length)} UTXO${utxos.length === 1 ? '' : 's'} · ${formatCount(history.length)} transaction${history.length === 1 ? '' : 's'}. Inspect on Scruple Explorer.`;
  });
</script>

<SeoHead
  title={pageTitle}
  description={pageDescription}
  path={address ? withBase(`/address/${address.address}`) : null}
  noindex={Boolean(error && !address)}
/>

<section class="container section">
  {#if error && !address}
    <ErrorNotice
      title="Address not available"
      message={error}
      code={code}
      hints={[
        'Scruple addresses use Bech32m (xsl1… mainnet, txsl1… testnet, dxsl1… devnet) or legacy hex (xsl1: / xsl2: followed by 64 hex characters).',
        'Address history is computed on demand by the node and can be slow on large chains.',
        'Pruned nodes may omit history below their prune height.'
      ]}
      retryHref="/"
    />
  {:else if address}
    <!-- mempool.space Address Title Bar -->
    <div class="mp-title-bar">
      <div class="mp-title-left">
        <h1><span class="title-kind">Address</span></h1>
        <div class="mp-title-hash">
          <HashLink value={address.address} kind="address" full />
        </div>
      </div>

      <div class="mp-title-actions">
        <span class="badge blue">xsl{address.version}</span>
        <span class="badge">{address.version === 1 ? 'single-key SQIsign' : 'M-of-N SQIsign multisig'}</span>
        {#if address.format === 'bech32m'}
          <span class="badge">Bech32m</span>
        {/if}
        {#if address.dataSource === 'scruple-electrum'}
          <span class="badge green" title="Served in O(log N) from scruple-electrum index">Electrum index</span>
        {/if}
        {#if address.doubleSpendDetected}
          <span class="val-pill sm red">Double-spend detected</span>
        {/if}
        {#if pendingEntries.length > 0}
          <span class="val-pill sm gold">{pendingEntries.length} pending</span>
        {/if}
        <span class="pill">
          <span class="live-dot" class:offline={live.offline} class:reconnecting={live.status === 'reconnecting'}></span>
          live
        </span>
        <button class="btn sm ghost" type="button" onclick={refresh} disabled={refreshing}>
          {refreshing ? 'Syncing…' : 'Refresh'}
        </button>
      </div>
    </div>

    {#if address.format === 'bech32m' && address.legacy}
      <div class="alt-address mono tiny">
        <span class="muted">Legacy format:</span>
        <HashLink value={address.legacy} kind="address" head={14} tail={10} />
      </div>
    {:else if address.format === 'legacy' && address.bech32m}
      <div class="alt-address mono tiny">
        <span class="muted">Bech32m format:</span>
        <HashLink value={address.bech32m} kind="address" head={16} tail={10} />
      </div>
    {/if}

    {#if address.historyUnavailable}
      <div class="warning mb-2">
        This node does not support <code>address_history</code>, so the transaction list may be
        empty even when the address has UTXOs. The UTXO balance below is still authoritative.
      </div>
    {/if}

    <!-- mempool.space 2-column Address Summary Box + QR Code -->
    <div class="mp-detail-box">
      <div class="address-summary-layout">
        <div class="mp-detail-grid">
          <div class="mp-detail-col">
            <div class="mp-row">
              <span class="mp-label">Mature balance</span>
              <span class="mp-value">
                <strong class="balance-hero" title={formatGrains(address.balance)}>
                  {formatXsl(address.balance)}
                </strong>
              </span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Immature balance</span>
              <span class="mp-value" class:accent-2={immatureNonZero}>
                {formatXsl(address.immature)}
              </span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Total received</span>
              <span class="mp-value">
                <span class="green-val">{formatXsl(address.received)}</span>
                {#if pendingReceived > 0n}
                  <span class="muted tiny" title="Unconfirmed mempool outputs to this address">
                    (+{formatXsl(pendingReceived)} pending)
                  </span>
                {/if}
              </span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Total sent</span>
              <span class="mp-value">
                <span>{formatXsl(address.sent)}</span>
                {#if pendingSent > 0n}
                  <span class="muted tiny" title="Unconfirmed mempool inputs spent from this address">
                    (+{formatXsl(pendingSent)} pending)
                  </span>
                {/if}
              </span>
            </div>
          </div>

          <div class="mp-detail-col">
            <div class="mp-row">
              <span class="mp-label">Total balance</span>
              <span class="mp-value">
                <strong class="accent" title="Confirmed balance ({formatGrains(address.totalBalance ?? address.balance)})">
                  {formatXsl(address.totalBalance ?? address.balance)}
                </strong>
                {#if pendingBalance !== 0n}
                  <span
                    class="badge {pendingBalance > 0n ? 'green' : 'red'}"
                    title="Unconfirmed mempool net change ({formatGrains(pendingBalance)}); projected balance once confirmed: {formatXsl(projectedBalance)}"
                  >
                    {pendingBalance > 0n ? '+' : ''}{formatXsl(pendingBalance)} pending → {formatXsl(projectedBalance)}
                  </span>
                {/if}
              </span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Fees paid</span>
              <span class="mp-value">{formatXsl(address.fees)}</span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Transactions</span>
              <span class="mp-value">{formatCount(address.txCount)}</span>
            </div>
            <div class="mp-row">
              <span class="mp-label">Unspent outputs / Pending</span>
              <span class="mp-value">
                <span>{formatCount(address.utxoCount)} UTXO{address.utxoCount === 1 ? '' : 's'}</span>
                <span class="muted">·</span>
                {#if Number(address.pending) > 0}
                  <span class="badge gold">{formatCount(address.pending)} pending</span>
                {:else}
                  <span class="muted">0 pending</span>
                {/if}
              </span>
            </div>
          </div>
        </div>

        <div class="address-qr-pane">
          <AddressQr
            address={address.address}
            format={address.format}
            network={address.network}
          />
        </div>
      </div>
    </div>

    <!-- mempool.space Transaction History Cards -->
    <div class="history-section mt-3">
      <div class="section-bar">
        <div class="section-bar-left">
          <h2>Transaction history</h2>
          <span class="mono small muted">{formatCount(filteredHistory.length)} transaction{filteredHistory.length === 1 ? '' : 's'}</span>
        </div>

        <div class="filter-group" role="group" aria-label="Filter address transactions">
          <button type="button" class:active={filter === 'all'} onclick={() => { filter = 'all'; pageNum = 0; }}>
            All ({formatCount(history.length)})
          </button>
          <button type="button" class:active={filter === 'in'} onclick={() => { filter = 'in'; pageNum = 0; }}>
            Received
          </button>
          <button type="button" class:active={filter === 'out'} onclick={() => { filter = 'out'; pageNum = 0; }}>
            Sent
          </button>
          {#if pendingEntries.length > 0}
            <button type="button" class:active={filter === 'pending'} onclick={() => { filter = 'pending'; pageNum = 0; }}>
              Pending ({formatCount(pendingEntries.length)})
            </button>
          {/if}
        </div>
      </div>

      {#if pagedHistory.length === 0}
        <div class="box">
          <div class="empty-state">
            <strong>No matching transactions</strong>
            <p>
              {history.length === 0
                ? 'No transactions touching this address were found by the node.'
                : 'No transactions match the selected filter.'}
            </p>
          </div>
        </div>
      {:else}
        <div class="history-cards">
          {#each pagedHistory as entry (entry.txid)}
            {@const net = asBigInt(entry.amount) ?? 0n}
            {@const confs = liveConfs(entry)}
            {@const expanded = expandedTxs[entry.txid]}
            {@const isLoading = Boolean(loadingTxs[entry.txid])}
            <article class="addr-tx-card" class:flash-tx={newTxids.has(entry.txid)}>
              <div class="addr-tx-head">
                <div class="addr-tx-id">
                  <HashLink value={entry.txid} kind="tx" head={16} tail={14} />
                  <span class="badge {directionClass(entry)}">{directionLabel(entry)}</span>
                  {#if entry.coinbase}
                    <span class="badge purple-tag">Coinbase</span>
                  {/if}
                </div>
                <div class="addr-tx-time">
                  {#if entry.block_height != null}
                    <a class="row-link small" href={withBase(`/block/${entry.block_height}`)}>
                      Block #{formatCount(entry.block_height)}
                    </a>
                    {#if entry.timestamp}
                      <span class="sep">·</span>
                      <span class="mono tiny muted" title={formatDateTime(entry.timestamp)}>
                        {formatDateTime(entry.timestamp)}
                      </span>
                      <span class="muted tiny">(<Age timestamp={entry.timestamp} />)</span>
                    {/if}
                  {:else}
                    <span class="val-pill sm red">Unconfirmed</span>
                  {/if}
                </div>
              </div>

              {#if expanded}
                {#if expanded.error}
                  <div class="expand-error small">{expanded.error}</div>
                {:else}
                  <div class="expanded-wrap">
                    <TxCard
                      tx={expanded}
                      highlightAddress={address.address}
                      showHeader={false}
                      confirmations={confs}
                      netAmount={entry.amount}
                    />
                  </div>
                {/if}
              {/if}

              <div class="addr-tx-foot">
                <div class="addr-tx-meta mono">
                  <button
                    type="button"
                    class="btn sm ghost"
                    onclick={() => toggleExpandTx(entry.txid)}
                    disabled={isLoading}
                  >
                    {#if isLoading}
                      Loading flow…
                    {:else if expanded}
                      Hide inputs &amp; outputs ▴
                    {:else}
                      Inspect inputs &amp; outputs ▾
                    {/if}
                  </button>
                  {#if entry.fee != null && !entry.coinbase}
                    <span class="muted tiny">Fee: {formatXsl(entry.fee)}</span>
                  {/if}
                </div>

                <div class="addr-tx-pills">
                  {#if entry.block_height != null}
                    <span class="val-pill sm green">
                      {formatCount(confs)} confirmation{confs === 1 ? '' : 's'}
                    </span>
                  {:else}
                    <span class="val-pill sm gold">Pending</span>
                  {/if}

                  <span
                    class="val-pill"
                    class:green={net > 0n}
                    class:red={net < 0n}
                    title={formatGrains(entry.amount)}
                  >
                    {net > 0n ? '+' : ''}{formatXsl(net)}
                  </span>
                </div>
              </div>
            </article>
          {/each}
        </div>

        {#if totalPages > 1}
          <div class="pagination mt-2">
            <button
              class="btn sm"
              type="button"
              disabled={safePage === 0}
              onclick={() => (pageNum = Math.max(0, safePage - 1))}
            >← Prev</button>
            <span class="status mono">
              Page {safePage + 1} of {totalPages}
            </span>
            <button
              class="btn sm"
              type="button"
              disabled={safePage >= totalPages - 1}
              onclick={() => (pageNum = Math.min(totalPages - 1, safePage + 1))}
            >Next →</button>
          </div>
        {/if}
      {/if}
    </div>

    <!-- Unspent Outputs (UTXOs) -->
    <div class="box mt-3">
      <div class="box-title">
        <span>Unspent outputs</span>
        <span class="mono tiny muted">
          {formatCount(utxos.length)} UTXO{utxos.length === 1 ? '' : 's'}
          {#if pendingOutputs.length > 0}
            · {formatCount(pendingOutputs.length)} pending
          {/if}
        </span>
      </div>
      {#if utxos.length === 0 && pendingOutputs.length === 0}
        <div class="empty-state">
          <strong>No unspent outputs</strong>
          <p>This address currently has no UTXOs in the node's active set.</p>
        </div>
      {:else}
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>Outpoint</th>
                <th>Creating txid</th>
                <th>Type</th>
                <th>Status</th>
                <th class="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {#each pendingOutputs as out}
                <tr>
                  <td class="mono muted">
                    {#if out.out_index != null}
                      mempool:#{out.out_index}
                    {:else}
                      mempool
                    {/if}
                  </td>
                  <td>{#if out.txid}<HashLink value={out.txid} kind="tx" head={12} tail={10} />{:else}—{/if}</td>
                  <td><span class="badge">Transfer</span></td>
                  <td><span class="badge gold">Unconfirmed</span></td>
                  <td class="num">
                    <span class="val-pill sm gold"><Amount grains={out.amount} /></span>
                  </td>
                </tr>
              {/each}
              {#each utxos as utxo}
                <tr>
                  <td>
                    {#if utxo.outpoint}
                      <a class="row-link" href={withBase(`/block/${utxo.outpoint.height}`)}>
                        {formatCount(utxo.outpoint.height)}:{utxo.outpoint.tx_index}:{utxo.outpoint.out_index}
                      </a>
                    {:else}
                      —
                    {/if}
                  </td>
                  <td>{#if utxo.txid}<HashLink value={utxo.txid} kind="tx" head={12} tail={10} />{:else}—{/if}</td>
                  <td>
                    {#if utxo.coinbase}
                      <span class="badge purple-tag">Coinbase</span>
                    {:else}
                      <span class="badge">Transfer</span>
                    {/if}
                  </td>
                  <td>
                    <span class="status-badges">
                      {#if utxo.mature}
                        <span class="badge green">Mature</span>
                      {:else}
                        <span class="badge gold">Immature</span>
                      {/if}
                      {#if utxo.spending_txid}
                        <a
                          class="badge gold"
                          href={withBase(`/tx/${utxo.spending_txid}`)}
                          title="Spent by unconfirmed mempool transaction {utxo.spending_txid}"
                        >
                          Spending
                        </a>
                      {/if}
                    </span>
                  </td>
                  <td class="num">
                    <span class="val-pill sm"><Amount grains={utxo.amount} /></span>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    <div class="note mt-2">
      {#if address.dataSource === 'scruple-electrum'}
        Address balance, UTXOs, and transaction history are served from the persistent
        <code>scruple-electrum</code> index (O(log N) lookup).
        {#if address.historyHasMore}
          Showing the most recent {formatCount(history.length)} of {formatCount(address.txCount)} transactions.
        {/if}
        This view updates automatically on new blocks and mempool activity.
      {:else}
        Address history is replayed by the node on demand; it is not a persistent per-address
        index. On pruned nodes, history below the prune height may be missing even though the
        active UTXO set is complete. This view updates automatically on new blocks and mempool activity.
      {/if}
    </div>
  {:else}
    <div class="empty-state"><strong>No address data</strong><p>The node returned no address record.</p></div>
  {/if}
</section>

<style>
  .title-kind {
    color: var(--muted);
    font-weight: 400;
  }

  .alt-address {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin: -0.35rem 0 0.85rem;
  }

  .address-summary-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 186px;
    align-items: stretch;
  }

  .address-qr-pane {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.85rem;
    border-left: 1px solid var(--line);
    background: rgba(0, 0, 0, 0.14);
  }

  @media (max-width: 1080px) {
    .address-summary-layout {
      grid-template-columns: minmax(0, 1fr);
    }

    .address-qr-pane {
      border-left: 0;
      border-top: 1px solid var(--line);
      padding: 0.85rem 1.1rem;
      justify-content: flex-start;
    }
  }

  .balance-hero {
    font-size: 1.02rem;
    font-weight: 600;
    color: var(--ink);
  }

  .green-val {
    color: var(--green);
  }

  .purple-tag {
    background: var(--purple);
    color: #fff;
  }

  .status-badges {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .history-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .section-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .section-bar-left {
    display: flex;
    align-items: baseline;
    gap: 0.65rem;
  }

  .filter-group {
    display: inline-flex;
    border: 1px solid var(--line-2);
    border-radius: 4px;
    overflow: hidden;
    background: var(--panel-2);
  }

  .filter-group button {
    border: 0;
    background: transparent;
    color: var(--muted);
    padding: 0.28rem 0.65rem;
    font-size: 0.72rem;
    font-weight: 500;
  }

  .filter-group button:hover {
    color: var(--ink);
  }

  .filter-group button.active {
    background: var(--purple);
    color: #fff;
  }

  .history-cards {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .addr-tx-card {
    background: var(--panel);
    border: 1px solid rgba(255, 255, 255, 0.065);
    border-radius: var(--radius);
    overflow: hidden;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
  }

  .addr-tx-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.65rem 1rem;
    background: rgba(0, 0, 0, 0.18);
    border-bottom: 1px solid var(--line);
  }

  .addr-tx-id {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    min-width: 0;
  }

  .addr-tx-id :global(a.hash) {
    font-size: 0.82rem;
    font-weight: 500;
  }

  .addr-tx-time {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .addr-tx-time .sep {
    color: var(--line-2);
  }

  .expanded-wrap {
    padding: 0.75rem;
    background: rgba(0, 0, 0, 0.12);
    border-bottom: 1px solid var(--line);
  }

  .expand-error {
    padding: 0.65rem 1rem;
    color: var(--red);
    border-bottom: 1px solid var(--line);
  }

  .addr-tx-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.65rem 1rem;
  }

  .addr-tx-meta {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .addr-tx-pills {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-left: auto;
  }
</style>
