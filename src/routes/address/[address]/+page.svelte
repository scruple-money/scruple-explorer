<script>
  import Age from '$lib/components/Age.svelte';
  import Amount from '$lib/components/Amount.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import HashLink from '$lib/components/HashLink.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import {
    formatCount,
    formatFeeNumber,
    formatXsl,
    shortAddress
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();

  let address = $derived(data.address);
  let error = $derived(data.error);
  let code = $derived(data.code);

  let history = $derived(address?.history ?? []);
  let utxos = $derived(address?.utxos ?? []);
  let pending = $derived(history.filter((entry) => entry.block_height == null));

  function directionClass(direction) {
    if (direction === 'received' || direction === 'mined') return 'green';
    if (direction === 'sent') return 'red';
    if (direction === 'self') return 'blue';
    return 'dim';
  }

  function refresh() {
    location.reload();
  }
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
  noindex={Boolean(error)}
/>

<section class="container section">
  {#if error}
    <ErrorNotice
      title="Address not available"
      message={error}
      code={code}
      hints={[
        'Scruple addresses start with xsl1: (single-key) or xsl2: (multisig) followed by 64 hex characters.',
        'Address history is computed on demand by the node and can be slow on large chains.',
        'Pruned nodes may omit history below their prune height.'
      ]}
      retryHref="/"
    />
  {:else if address}
    <div class="page-head">
      <div>
        <h1>Address</h1>
        <div class="inline mt-1">
          <span class="badge blue">xsl{address.version}</span>
          <span class="badge">{address.version === 1 ? 'single-key SQIsign' : 'M-of-N SQIsign multisig'}</span>
          {#if pending.length > 0}
            <span class="badge gold">{pending.length} pending</span>
          {/if}
        </div>
        <div class="hash-line mt-1">
          <HashLink value={address.address} kind="address" full />
        </div>
      </div>
      <div class="head-actions">
        <button class="btn sm ghost" type="button" onclick={refresh}>Refresh</button>
      </div>
    </div>

    {#if address.historyUnavailable}
      <div class="warning mt-2">
        This node does not support <code>address_history</code>, so the transaction list may be
        empty even when the address has UTXOs. The UTXO balance below is still authoritative.
      </div>
    {/if}

    <div class="box mt-2">
      <div class="box-title">
        <span>Balance</span>
        <span class="mono tiny muted">{formatCount(address.txCount)} transactions</span>
      </div>
      <div class="table-wrap">
        <table class="table balance-table">
          <tbody>
            <tr>
              <td>Mature balance</td>
              <td class="num strong">{formatXsl(address.balance)}</td>
            </tr>
            <tr>
              <td>Immature balance</td>
              <td class="num">{formatXsl(address.immature)}</td>
            </tr>
            <tr>
              <td>Received</td>
              <td class="num">{formatXsl(address.received)}</td>
            </tr>
            <tr>
              <td>Sent</td>
              <td class="num">{formatXsl(address.sent)}</td>
            </tr>
            <tr>
              <td>Fees paid</td>
              <td class="num">{formatXsl(address.fees)}</td>
            </tr>
            <tr>
              <td>Unspent outputs</td>
              <td class="num">{formatCount(address.utxoCount)}</td>
            </tr>
            <tr>
              <td>Pending</td>
              <td class="num">{formatCount(address.pending)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="box mt-2">
      <div class="box-title">
        <span>Unspent outputs</span>
        <span class="mono tiny muted">{formatCount(utxos.length)} UTXO{utxos.length === 1 ? '' : 's'}</span>
      </div>
      {#if utxos.length === 0}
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
                <th class="num">Amount</th>
                <th>Type</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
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
                  <td>{#if utxo.txid}<HashLink value={utxo.txid} kind="tx" />{:else}—{/if}</td>
                  <td class="num"><Amount grains={utxo.amount} /></td>
                  <td>
                    {#if utxo.coinbase}
                      <span class="badge gold">Coinbase</span>
                    {:else}
                      <span class="badge">Transfer</span>
                    {/if}
                  </td>
                  <td>
                    {#if utxo.mature}
                      <span class="badge green">Mature</span>
                    {:else}
                      <span class="badge red">Immature</span>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    <div class="box mt-2">
      <div class="box-title">
        <span>Transaction history</span>
        <span class="mono tiny muted">{formatCount(history.length)} entr{history.length === 1 ? 'y' : 'ies'}</span>
      </div>
      {#if history.length === 0}
        <div class="empty-state">
          <strong>No history</strong>
          <p>No transactions touching this address were found by the node.</p>
        </div>
      {:else}
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>Transaction</th>
                <th>Direction</th>
                <th class="num">Net amount</th>
                <th class="num">Fee</th>
                <th>Block</th>
                <th>Time</th>
                <th class="num">Confirmations</th>
              </tr>
            </thead>
            <tbody>
              {#each history as entry}
                <tr>
                  <td><HashLink value={entry.txid} kind="tx" head={10} tail={8} /></td>
                  <td>
                    <span class="badge {directionClass(entry.direction)}">{entry.direction}</span>
                    {#if entry.coinbase}<span class="badge gold">coinbase</span>{/if}
                  </td>
                  <td class="num"><Amount grains={entry.amount} signed /></td>
                  <td class="num">{formatXsl(entry.fee)}</td>
                  <td>
                    {#if entry.block_height != null}
                      <a class="row-link" href={withBase(`/block/${entry.block_height}`)}>{formatCount(entry.block_height)}</a>
                    {:else}
                      <span class="badge gold">pending</span>
                    {/if}
                  </td>
                  <td>{#if entry.timestamp}<Age timestamp={entry.timestamp} />{:else}<span class="muted">—</span>{/if}</td>
                  <td class="num">{entry.block_height != null ? formatCount(entry.confirmations) : '—'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    <div class="note mt-2">
      Address history is replayed by the node on demand; it is not a persistent per-address
      index. On pruned nodes, history below the prune height may be missing even though the
      active UTXO set is complete. Fee rates are shown in grains per byte.
    </div>
  {:else}
    <div class="empty-state"><strong>No address data</strong><p>The node returned no address record.</p></div>
  {/if}
</section>

<style>
  .page-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1.5rem;
    flex-wrap: wrap;
  }

  .hash-line {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .head-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .balance-table td:first-child {
    color: var(--muted);
    font-size: 0.76rem;
  }

  .balance-table td.strong {
    color: var(--ink);
    font-weight: 600;
  }
</style>
