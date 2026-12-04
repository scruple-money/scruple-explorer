<script>
  import { onMount, untrack } from 'svelte';
  import Age from '$lib/components/Age.svelte';
  import Amount from '$lib/components/Amount.svelte';
  import CopyButton from '$lib/components/CopyButton.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import HashLink from '$lib/components/HashLink.svelte';
  import TxFlow from '$lib/components/TxFlow.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import {
    feeTextColor,
    formatBytes,
    formatCount,
    formatDateTime,
    formatFeeNumber,
    formatXsl
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();

  let detail = $state(untrack(() => data.detail));
  let error = $state(untrack(() => data.error));
  let code = $state(untrack(() => data.code));
  let refreshing = $state(false);

  $effect(() => {
    detail = data.detail;
    error = data.error;
    code = data.code;
  });

  let tx = $derived(detail?.tx ?? null);
  let status = $derived(tx?.status ?? 'unknown');
  let confirmed = $derived(status === 'confirmed');
  let mempool = $derived(status === 'mempool');
  let inputs = $derived(tx?.inputs ?? []);
  let outputs = $derived(tx?.outputs ?? []);
  let summaryOnly = $derived(Boolean(tx?.summary_only));

  async function refresh() {
    if (!tx || refreshing) return;
    refreshing = true;
    try {
      const response = await fetch(withBase(`/api/tx/${tx.txid}`), {
        headers: { accept: 'application/json' }
      });
      const body = await response.json();
      if (!response.ok) {
        error = body.error ?? 'Could not refresh transaction.';
        code = body.code ?? 'error';
      } else {
        detail = body;
        error = null;
        code = null;
      }
    } catch (err) {
      error = err?.message ?? 'Could not refresh transaction.';
      code = 'network';
    } finally {
      refreshing = false;
    }
  }

  onMount(() => {
    if (!data.detail) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 30_000);
    return () => clearInterval(timer);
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
    const sizeSummary = tx.size != null ? ` · ${formatBytes(tx.size)}` : '';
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
    <div class="page-head">
      <div>
        <h1>Transaction</h1>
        <div class="inline mt-1">
          {#if confirmed}
            <span class="badge green">confirmed</span>
            <span class="badge">{formatCount(tx.confirmations)} confirmations</span>
          {:else if mempool}
            <span class="badge gold">mempool</span>
            <span class="badge">unconfirmed</span>
          {:else}
            <span class="badge">{status}</span>
          {/if}
          {#if tx.is_coinbase}<span class="badge gold">coinbase</span>{/if}
          {#if tx.lookup === 'block-scan'}<span class="badge blue">block scan</span>{/if}
          {#if summaryOnly}<span class="badge red">summary only</span>{/if}
        </div>
        <div class="hash-line mt-1">
          <HashLink value={tx.txid} kind="tx" full />
        </div>
      </div>
      <div class="head-actions">
        {#if tx.block_height !== null && tx.block_height !== undefined}
          <a class="btn sm" href={withBase(`/block/${tx.block_height}`)}>Block {formatCount(tx.block_height)}</a>
        {/if}
        {#if mempool}
          <a class="btn sm" href={withBase('/mempool')}>Mempool</a>
        {/if}
        <button class="btn sm ghost" type="button" onclick={refresh} disabled={refreshing}>
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
    </div>

    {#if summaryOnly}
      <div class="warning mt-2">
        This node returned a summary rather than decoded inputs and outputs. Start the node with
        <code>--txindex</code> (or use a current node build) to see the full transaction body.
      </div>
    {/if}

    <div class="box mt-2">
      <div class="box-title">
        <span>Overview</span>
        <span class="mono tiny muted">{inputs.length} in · {outputs.length} out</span>
      </div>
      <dl class="kv-grid">
        <div class="kv wide">
          <dt>Transaction ID</dt>
          <dd><HashLink value={tx.txid} kind="tx" full /></dd>
        </div>
        {#if tx.block_hash}
          <div class="kv wide">
            <dt>Block hash</dt>
            <dd><HashLink value={tx.block_hash} kind="block" full /></dd>
          </div>
        {/if}
        <div class="kv"><dt>Status</dt><dd>{status}</dd></div>
        <div class="kv"><dt>Block height</dt><dd>{tx.block_height ?? '—'}</dd></div>
        <div class="kv"><dt>Size</dt><dd>{formatBytes(tx.bytes)}</dd></div>
        <div class="kv"><dt>Fee rate</dt><dd class="mono" style={`color: ${feeTextColor(tx.fee_per_byte)}`}>{tx.fee_per_byte === null || tx.fee_per_byte === undefined ? '—' : `${formatFeeNumber(tx.fee_per_byte)} gr/B`}</dd></div>
        <div class="kv"><dt>Fee</dt><dd>{tx.fee === null || tx.fee === undefined ? '—' : formatXsl(tx.fee)}</dd></div>
        <div class="kv"><dt>Value</dt><dd><Amount grains={detail?.outputTotal} /></dd></div>
        <div class="kv"><dt>Timestamp</dt><dd>{tx.timestamp ? formatDateTime(tx.timestamp) : '—'}</dd></div>
        <div class="kv"><dt>Age</dt><dd>{#if tx.timestamp}<Age timestamp={tx.timestamp} />{:else}—{/if}</dd></div>
        <div class="kv"><dt>Input total</dt><dd><Amount grains={detail?.inputTotal} /></dd></div>
        <div class="kv"><dt>Output total</dt><dd><Amount grains={detail?.outputTotal} /></dd></div>
      </dl>
    </div>

    <div class="box mt-2">
      <div class="box-title">
        <span>Flow</span>
        <span class="mono tiny muted">inputs → outputs</span>
      </div>
      <TxFlow {inputs} {outputs} coinbase={tx.is_coinbase} />
    </div>

    <div class="box mt-2">
      <div class="box-title">
        <span>Inputs</span>
        <span class="mono tiny muted">{inputs.length} spent output{inputs.length === 1 ? '' : 's'}</span>
      </div>
      {#if inputs.length === 0}
        <div class="empty-state">
          <strong>{tx.is_coinbase ? 'Coinbase has no inputs' : 'No decoded inputs'}</strong>
          <p>{tx.is_coinbase ? 'The coinbase transaction creates new coins from the subsidy and fees.' : 'The node did not return decoded input data.'}</p>
        </div>
      {:else}
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th class="num">#</th>
                <th>Outpoint</th>
                <th>Address</th>
                <th class="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {#each inputs as input, index}
                <tr>
                  <td class="num">{index}</td>
                  <td>
                    {#if input.height !== null && input.height !== undefined}
                      <a class="row-link" href={withBase(`/block/${input.height}`)}>
                        {formatCount(input.height)}:{input.tx_index}:{input.out_index}
                      </a>
                    {:else}
                      —
                    {/if}
                  </td>
                  <td>
                    {#if input.address}
                      <HashLink value={input.address} kind="address" />
                    {:else}
                      <span class="muted">unresolved</span>
                    {/if}
                  </td>
                  <td class="num">
                    {#if input.amount !== null && input.amount !== undefined}
                      <Amount grains={input.amount} />
                    {:else}
                      —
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
        <span>Outputs</span>
        <span class="mono tiny muted">{outputs.length} created output{outputs.length === 1 ? '' : 's'}</span>
      </div>
      {#if outputs.length === 0}
        <div class="empty-state">
          <strong>No decoded outputs</strong>
          <p>The node did not return decoded output data.</p>
        </div>
      {:else}
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th class="num">#</th>
                <th>Address</th>
                <th>Version</th>
                <th class="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {#each outputs as output}
                <tr>
                  <td class="num">{output.index}</td>
                  <td><HashLink value={output.address} kind="address" /></td>
                  <td><span class="badge blue">xsl{output.addr_version}</span></td>
                  <td class="num"><Amount grains={output.amount} /></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    {#if mempool}
      <div class="note mt-2">
        This transaction is unconfirmed. Scruple uses Dandelion++ stem relay with an embargo
        timer, so a freshly originated transaction may take a moment to appear on other nodes.
      </div>
    {/if}

    {#if tx.raw_hex}
      <details class="raw mt-2">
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
</style>
