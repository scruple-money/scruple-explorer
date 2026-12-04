<script>
  import Age from '$lib/components/Age.svelte';
  import Amount from '$lib/components/Amount.svelte';
  import CopyButton from '$lib/components/CopyButton.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import HashLink from '$lib/components/HashLink.svelte';
  import TxTable from '$lib/components/TxTable.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import {
    feeColor,
    feeTextColor,
    formatBytes,
    formatCount,
    formatDateTime,
    formatFeeNumber,
    formatWork,
    shadeHex
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();

  let detail = $derived(data.detail);
  let error = $derived(data.error);
  let code = $derived(data.code);

  let block = $derived(detail?.block ?? null);
  let meta = $derived(detail?.meta ?? null);
  let coinbase = $derived(block?.txs?.find((tx) => tx.is_coinbase) ?? null);
  let txs = $derived(block?.txs ?? []);
  let decoded = $derived(Boolean(meta?.decoded));
  let txids = $derived(block?.txids ?? []);

  let feeRate = $derived.by(() => {
    if (!meta) return 0;
    const size = Number(meta.size) || 0;
    const fees = Number(meta.fees) || 0;
    return size > 0 ? fees / size : 0;
  });

  let cubeStyle = $derived.by(() => {
    const base = feeRate > 0 ? feeColor(feeRate) : '#232838';
    return `--cube-bg: ${base}; --cube-top: ${shadeHex(base, 1.3)}; --cube-side: ${shadeHex(base, 0.66)};`;
  });

  function refresh() {
    location.reload();
  }
  let pageTitle = $derived(meta ? `Block #${formatCount(meta.height)} — Scruple Explorer` : 'Block — Scruple Explorer');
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

<section class="container section">
  {#if error}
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
    <div class="page-head">
      <div class="title-row">
        <span class="block-cube" style={cubeStyle} aria-hidden="true"></span>
        <div>
          <h1>Block <span class="accent">#{formatCount(meta.height)}</span></h1>
          <div class="inline mt-1">
            <span class="badge green">confirmed</span>
            {#if meta.confirmations > 0}
              <span class="badge">{formatCount(meta.confirmations)} confirmations</span>
            {/if}
            <span class="badge blue">{block.tx_count} tx</span>
            <span class="mono tiny muted"><Age timestamp={block.timestamp} /></span>
          </div>
          <div class="hash-line mt-1">
            <HashLink value={block.hash} kind="block" full />
          </div>
        </div>
      </div>
      <div class="head-actions">
        {#if meta.prevHeight !== null}
          <a class="btn sm" href={withBase(`/block/${meta.prevHeight}`)}>← {formatCount(meta.prevHeight)}</a>
        {/if}
        {#if meta.nextHeight !== null}
          <a class="btn sm" href={withBase(`/block/${meta.nextHeight}`)}>{formatCount(meta.nextHeight)} →</a>
        {/if}
        <button class="btn sm ghost" type="button" onclick={refresh}>Refresh</button>
      </div>
    </div>

    <div class="box mt-2">
      <div class="box-title">
        <span>Block header</span>
        <span class="mono tiny muted">85-byte canonical header</span>
      </div>
      <dl class="kv-grid">
        <div class="kv wide">
          <dt>Block hash</dt>
          <dd><HashLink value={block.hash} kind="block" full /></dd>
        </div>
        <div class="kv wide">
          <dt>Previous hash</dt>
          {#if meta.height === 0}
            <dd>
              <HashLink value={block.prev_hash} full />
              <span class="tiny muted"> · genesis anchor commitment, not a block</span>
            </dd>
          {:else}
            <dd><HashLink value={block.prev_hash} kind="block" full /></dd>
          {/if}
        </div>
        <div class="kv"><dt>Timestamp</dt><dd>{formatDateTime(block.timestamp)}</dd></div>
        <div class="kv"><dt>Transactions</dt><dd>{formatCount(block.tx_count)}</dd></div>
        <div class="kv"><dt>Size</dt><dd>{formatBytes(block.bytes)}</dd></div>
        <div class="kv"><dt>Fee rate</dt><dd class="mono" style={`color: ${feeTextColor(feeRate)}`}>{formatFeeNumber(feeRate)} gr/B</dd></div>
        <div class="kv"><dt>Reward</dt><dd><Amount grains={meta.rewardTotal} /></dd></div>
        <div class="kv"><dt>Fees</dt><dd><Amount grains={meta.fees} /></dd></div>
        <div class="kv"><dt>Subsidy</dt><dd><Amount grains={meta.subsidy} /></dd></div>
        <div class="kv"><dt>Coinbase value</dt><dd><Amount grains={meta.coinbaseValue} /></dd></div>
        <div class="kv"><dt>Miner</dt><dd>{#if meta.miner}<HashLink value={meta.miner} kind="address" />{:else}—{/if}</dd></div>
        <div class="kv"><dt>Target bits</dt><dd>{block.target_bits}</dd></div>
        <div class="kv"><dt>Nonce</dt><dd>{formatCount(block.nonce)}</dd></div>
        <div class="kv"><dt>Work</dt><dd>{formatWork(meta.work)}</dd></div>
        <div class="kv"><dt>Difficulty</dt><dd>{formatWork(meta.work)}</dd></div>
        <div class="kv wide">
          <dt>Merkle root</dt>
          <dd><HashLink value={block.merkle_root} full /></dd>
        </div>
      </dl>
    </div>

    {#if meta.height === 0}
      <div class="note mt-2">
        Genesis block: its coinbase subsidy is an unspendable burn output to the genesis anchor
        commitment. It is not inserted into the active UTXO set.
      </div>
    {/if}

    {#if coinbase}
      <div class="box mt-2">
        <div class="box-title">
          <span>Coinbase</span>
          <HashLink value={coinbase.txid} kind="tx" />
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th class="num">Output</th>
                <th>Address</th>
                <th class="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {#each coinbase.outputs as output}
                <tr>
                  <td class="num">{output.index}</td>
                  <td><HashLink value={output.address} kind="address" /></td>
                  <td class="num"><Amount grains={output.amount} /></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {:else if meta.coinbaseTxid}
      <div class="box mt-2">
        <div class="box-title">
          <span>Coinbase</span>
          <HashLink value={meta.coinbaseTxid} kind="tx" />
        </div>
        <p class="small muted">
          This node build returned only transaction IDs. The coinbase transaction is shown above;
          decoded outputs require a verbose <code>get_block</code> response.
        </p>
      </div>
    {/if}

    <div class="box mt-2">
      <div class="box-title">
        <span>Transactions</span>
        <span class="mono tiny muted">{formatCount(block.tx_count)} total</span>
      </div>
      {#if decoded}
        <TxTable {txs} />
      {:else}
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
      {/if}
    </div>

    {#if block.raw_hex}
      <details class="raw mt-2">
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
  .page-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1.5rem;
    flex-wrap: wrap;
  }

  .title-row {
    display: flex;
    align-items: flex-start;
    gap: 1.1rem;
  }

  .block-cube {
    position: relative;
    width: 54px;
    height: 54px;
    margin-top: 12px;
    background: var(--cube-bg);
    flex-shrink: 0;
  }

  .block-cube::after {
    content: '';
    position: absolute;
    width: 54px;
    height: 10.4px;
    top: -10.4px;
    left: -8.6px;
    background: var(--cube-top);
    transform: skew(40deg);
    transform-origin: top;
  }

  .block-cube::before {
    content: '';
    position: absolute;
    width: 8.6px;
    height: 54px;
    top: -5.2px;
    left: -8.6px;
    background: var(--cube-side);
    transform: skewY(50deg);
    transform-origin: top;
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
