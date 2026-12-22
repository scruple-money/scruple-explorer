<script>
  import Age from './Age.svelte';
  import Amount from './Amount.svelte';
  import HashLink from './HashLink.svelte';
  import {
    addressesEqual,
    asBigInt,
    feeTextColor,
    formatBytes,
    formatCount,
    formatDateTime,
    formatFeeNumber,
    formatGrains,
    formatXsl,
    shortHash
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let {
    tx,
    highlightAddress = null,
    showHeader = true,
    showDetails = $bindable(false),
    showDetailsToggle = false,
    confirmations = null,
    netAmount = null,
    index = null
  } = $props();

  const INITIAL_VISIBLE = 12;
  let showAllInputs = $state(false);
  let showAllOutputs = $state(false);

  let inputs = $derived(Array.isArray(tx?.inputs) ? tx.inputs : []);
  let outputs = $derived(Array.isArray(tx?.outputs) ? tx.outputs : []);
  let visibleInputs = $derived(showAllInputs ? inputs : inputs.slice(0, INITIAL_VISIBLE));
  let visibleOutputs = $derived(showAllOutputs ? outputs : outputs.slice(0, INITIAL_VISIBLE));

  let isCoinbase = $derived(Boolean(tx?.is_coinbase));
  let effectiveConfirmations = $derived(
    confirmations !== null && confirmations !== undefined
      ? confirmations
      : tx?.confirmations ?? null
  );
  let isConfirmed = $derived(
    tx?.status === 'confirmed' ||
      (tx?.block_height !== null && tx?.block_height !== undefined) ||
      (effectiveConfirmations !== null && Number(effectiveConfirmations) > 0)
  );

  let outputTotal = $derived.by(() => {
    if (tx?.output_total !== null && tx?.output_total !== undefined) {
      return tx.output_total;
    }
    let sum = 0n;
    for (const o of outputs) {
      const v = asBigInt(o?.amount);
      if (v !== null) sum += v;
    }
    return sum.toString();
  });

  let netBigInt = $derived(asBigInt(netAmount));

  function isHighlighted(addr) {
    return addressesEqual(addr, highlightAddress);
  }
</script>

<article class="tx-card">
  {#if showHeader}
    <div class="tx-card-head">
      <div class="tx-head-left">
        {#if index !== null && index !== undefined}
          <span class="tx-idx mono">#{index}</span>
        {/if}
        <HashLink value={tx.txid} kind="tx" head={16} tail={14} />
        {#if isCoinbase}
          <span class="badge purple-badge">Coinbase</span>
        {/if}
      </div>
      <div class="tx-head-right">
        {#if tx.timestamp}
          <span class="tx-ts mono" title={formatDateTime(tx.timestamp)}>
            {formatDateTime(tx.timestamp)}
          </span>
          <span class="tx-age muted tiny">(<Age timestamp={tx.timestamp} />)</span>
        {:else if !isConfirmed}
          <span class="badge gold">In Mempool</span>
        {/if}
        {#if showDetailsToggle}
          <button
            type="button"
            class="btn sm ghost details-btn"
            class:active={showDetails}
            onclick={() => (showDetails = !showDetails)}
          >
            {showDetails ? 'Hide details' : 'Details'}
          </button>
        {/if}
      </div>
    </div>
  {/if}

  <div class="tx-card-body">
    <div class="tx-col inputs-col">
      {#if isCoinbase}
        <div class="io-row coinbase-row">
          <span class="io-arrow coinbase-icon" aria-hidden="true">★</span>
          <span class="coinbase-label">Coinbase (Newly Generated Coins)</span>
        </div>
      {:else if inputs.length === 0}
        <div class="io-empty">
          {tx?.summary_only ? `${formatCount(tx?.input_count ?? 0)} input(s) · summary only` : 'No decoded inputs'}
        </div>
      {:else}
        {#each visibleInputs as input, i}
          {@const hi = isHighlighted(input.address)}
          <div class="io-item" class:highlighted={hi}>
            <div class="io-row">
              {#if input.height !== null && input.height !== undefined}
                <a
                  class="io-arrow spent-arrow"
                  href={withBase(`/block/${input.height}`)}
                  title={`Spent output from block #${formatCount(input.height)} (${input.height}:${input.tx_index}:${input.out_index})`}
                >←</a>
              {:else}
                <span class="io-arrow spent-arrow" aria-hidden="true">←</span>
              {/if}

              <div class="io-addr">
                {#if input.address}
                  <HashLink
                    value={input.address}
                    kind="address"
                    head={12}
                    tail={10}
                    copy={showDetails}
                  />
                {:else if input.height !== null && input.height !== undefined}
                  <a class="hash" href={withBase(`/block/${input.height}`)}>
                    {formatCount(input.height)}:{input.tx_index}:{input.out_index}
                  </a>
                {:else}
                  <span class="muted mono tiny">unresolved input #{i}</span>
                {/if}
              </div>

              <div class="io-amount">
                {#if input.amount !== null && input.amount !== undefined}
                  <Amount grains={input.amount} />
                {:else}
                  <span class="muted mono">—</span>
                {/if}
              </div>
            </div>

            {#if showDetails}
              <div class="io-details mono">
                <span>Input #{i}</span>
                {#if input.spending_condition}
                  <span
                    class="cond-pill"
                    class:v2={input.spending_condition.version === 2}
                  >
                    {input.spending_condition.shortLabel}
                  </span>
                {:else if input.addr_version}
                  <span class="cond-pill" class:v2={input.addr_version === 2}>
                    xsl{input.addr_version} ({input.addr_version === 2 ? 'multisig' : 'single-key'})
                  </span>
                {/if}
                {#if input.auth_index !== null && input.auth_index !== undefined}
                  <a class="auth-ref" href={`#auth-${input.auth_index}`}>
                    Auth #{input.auth_index}
                  </a>
                {/if}
                {#if input.height !== null && input.height !== undefined}
                  <span>
                    Outpoint:
                    <a href={withBase(`/block/${input.height}`)}>
                      {formatCount(input.height)}:{input.tx_index}:{input.out_index}
                    </a>
                  </span>
                {/if}
                {#if input.prev_txid}
                  <span>
                    Prev tx:
                    <a href={withBase(`/tx/${input.prev_txid}`)} title={input.prev_txid}>
                      {shortHash(input.prev_txid, 6, 6)}
                    </a>
                  </span>
                {/if}
                {#if input.amount !== null && input.amount !== undefined}
                  <span>{formatGrains(input.amount)}</span>
                {/if}
                {#if input.wire_bytes}
                  <span class="dim">{input.wire_bytes} B</span>
                {/if}
              </div>
            {/if}
          </div>
        {/each}

        {#if inputs.length > INITIAL_VISIBLE}
          <button
            type="button"
            class="expand-io-btn"
            onclick={() => (showAllInputs = !showAllInputs)}
          >
            {showAllInputs
              ? 'Show fewer inputs'
              : `Show all ${formatCount(inputs.length)} inputs (+${formatCount(inputs.length - INITIAL_VISIBLE)} more)`}
          </button>
        {/if}
      {/if}
    </div>

    <div class="tx-mid-arrow" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </div>

    <div class="tx-col outputs-col">
      {#if outputs.length === 0}
        <div class="io-empty">
          {tx?.summary_only ? `${formatCount(tx?.output_count ?? 0)} output(s) · summary only` : 'No decoded outputs'}
        </div>
      {:else}
        {#each visibleOutputs as output}
          {@const hi = isHighlighted(output.address)}
          <div class="io-item" class:highlighted={hi}>
            <div class="io-row">
              <div class="io-addr">
                {#if output.address}
                  <HashLink
                    value={output.address}
                    kind="address"
                    head={12}
                    tail={10}
                    copy={showDetails}
                  />
                {:else}
                  <span class="muted mono tiny">OP_RETURN / unparsed output #{output.index}</span>
                {/if}
              </div>

              <div class="io-amount">
                <Amount grains={output.amount} />
              </div>

              <span class="io-arrow out-arrow" title={`Output #${output.index}`} aria-hidden="true">→</span>
            </div>

            {#if showDetails}
              <div class="io-details mono">
                <span>Output #{output.index}</span>
                {#if output.spending_condition}
                  <span
                    class="cond-pill"
                    class:v2={output.spending_condition.version === 2}
                  >
                    {output.spending_condition.shortLabel}
                  </span>
                {:else if output.addr_version}
                  <span class="cond-pill" class:v2={output.addr_version === 2}>
                    xsl{output.addr_version} ({output.addr_version === 2 ? 'multisig' : 'single-key'})
                  </span>
                {/if}
                {#if output.addr_hash}
                  <span title={output.addr_hash}>Hash: {shortHash(output.addr_hash, 6, 6)}</span>
                {/if}
                {#if output.amount !== null && output.amount !== undefined}
                  <span>{formatGrains(output.amount)}</span>
                {/if}
                {#if output.wire_bytes}
                  <span class="dim">{output.wire_bytes} B</span>
                {/if}
              </div>
            {/if}
          </div>
        {/each}

        {#if outputs.length > INITIAL_VISIBLE}
          <button
            type="button"
            class="expand-io-btn"
            onclick={() => (showAllOutputs = !showAllOutputs)}
          >
            {showAllOutputs
              ? 'Show fewer outputs'
              : `Show all ${formatCount(outputs.length)} outputs (+${formatCount(outputs.length - INITIAL_VISIBLE)} more)`}
          </button>
        {/if}
      {/if}
    </div>
  </div>

  <div class="tx-card-foot">
    <div class="tx-foot-meta mono">
      {#if !isCoinbase}
        {#if tx.fee_per_byte !== null && tx.fee_per_byte !== undefined}
          <span style={`color: ${feeTextColor(tx.fee_per_byte)}`}>
            {formatFeeNumber(tx.fee_per_byte)} gr/B
          </span>
          <span class="sep">·</span>
        {/if}
        {#if tx.fee !== null && tx.fee !== undefined}
          <span class="muted">{formatXsl(tx.fee)} fee</span>
          <span class="sep">·</span>
        {/if}
      {:else}
        <span class="muted">Block reward</span>
        <span class="sep">·</span>
      {/if}
      {#if tx.bytes}
        <span class="muted">{formatBytes(tx.bytes)}</span>
      {/if}
    </div>

    <div class="tx-foot-pills">
      {#if showHeader}
        {#if isConfirmed}
          {#if effectiveConfirmations !== null && Number(effectiveConfirmations) > 0}
            <span class="val-pill sm green">
              {formatCount(effectiveConfirmations)} confirmation{Number(effectiveConfirmations) === 1 ? '' : 's'}
            </span>
          {:else if tx.block_height !== null && tx.block_height !== undefined}
            <a class="val-pill sm green" href={withBase(`/block/${tx.block_height}`)}>
              Block #{formatCount(tx.block_height)}
            </a>
          {/if}
        {:else}
          <span class="val-pill sm red">Unconfirmed</span>
        {/if}
      {/if}

      {#if netBigInt !== null}
        <span class="val-pill" class:green={netBigInt > 0n} class:red={netBigInt < 0n}>
          {netBigInt > 0n ? '+' : ''}{formatXsl(netBigInt)}
        </span>
      {:else}
        <span class="val-pill">{formatXsl(outputTotal)}</span>
      {/if}
    </div>
  </div>
</article>

<style>
  .tx-card {
    background: var(--panel);
    border: 1px solid rgba(255, 255, 255, 0.065);
    border-radius: var(--radius);
    overflow: hidden;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
  }

  .tx-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.65rem 1rem;
    background: rgba(0, 0, 0, 0.2);
    border-bottom: 1px solid var(--line);
  }

  .tx-head-left {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
    flex-wrap: wrap;
  }

  .tx-idx {
    font-size: 0.68rem;
    color: var(--dim);
  }

  .tx-head-left :global(a.hash) {
    font-size: 0.82rem;
    font-weight: 500;
  }

  .tx-head-right {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    font-size: 0.74rem;
    color: var(--muted);
  }

  .tx-ts {
    font-size: 0.74rem;
    color: var(--ink-2);
  }

  .purple-badge {
    background: var(--purple);
    color: #fff;
  }

  .details-btn.active {
    background: var(--blue);
    border-color: var(--blue);
    color: #fff;
  }

  .tx-card-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 40px minmax(0, 1fr);
    align-items: start;
    gap: 0.4rem;
    padding: 0.85rem 1rem;
  }

  .tx-col {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
  }

  .tx-mid-arrow {
    display: flex;
    align-items: center;
    justify-content: center;
    padding-top: 0.35rem;
    color: var(--accent);
    opacity: 0.85;
  }

  .io-item {
    border-radius: 4px;
    background: rgba(0, 0, 0, 0.16);
    border: 1px solid transparent;
    transition: background 120ms ease, border-color 120ms ease;
  }

  .io-item:hover {
    background: rgba(255, 255, 255, 0.035);
  }

  .io-item.highlighted {
    background: rgba(0, 221, 255, 0.08);
    border-color: rgba(0, 221, 255, 0.35);
  }

  .io-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0.6rem;
    min-width: 0;
  }

  .coinbase-row {
    background: rgba(98, 37, 178, 0.14);
    border: 1px solid rgba(147, 57, 244, 0.3);
    border-radius: 4px;
  }

  .coinbase-icon {
    color: var(--yellow);
    font-size: 0.8rem;
  }

  .coinbase-label {
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--ink);
  }

  .io-arrow {
    flex-shrink: 0;
    font-family: var(--mono);
    font-size: 0.85rem;
    font-weight: 700;
    line-height: 1;
    text-decoration: none;
  }

  .spent-arrow {
    color: var(--red);
  }

  .spent-arrow:hover {
    color: #ff8590;
    text-decoration: none;
  }

  .out-arrow {
    color: var(--green-badge);
  }

  .io-addr {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
  }

  .io-addr :global(.hash-short) {
    max-width: 100%;
  }

  .io-addr :global(a.hash) {
    font-size: 0.78rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .io-amount {
    flex-shrink: 0;
    margin-left: auto;
    font-size: 0.78rem;
    font-weight: 500;
    color: var(--ink);
    text-align: right;
  }

  .io-details {
    display: flex;
    align-items: center;
    gap: 0.85rem;
    flex-wrap: wrap;
    padding: 0.35rem 0.65rem 0.45rem 1.8rem;
    border-top: 1px solid rgba(255, 255, 255, 0.05);
    background: rgba(0, 0, 0, 0.18);
    font-size: 0.68rem;
    color: var(--muted);
  }

  .io-details a {
    color: var(--accent);
  }

  .cond-pill {
    display: inline-flex;
    align-items: center;
    padding: 0.06rem 0.36rem;
    border-radius: 3px;
    background: rgba(0, 124, 250, 0.22);
    color: #9ecbff;
    font-size: 0.64rem;
    font-weight: 500;
  }

  .cond-pill.v2 {
    background: rgba(147, 57, 244, 0.28);
    color: #dfc2ff;
  }

  .auth-ref {
    display: inline-flex;
    align-items: center;
    padding: 0.06rem 0.36rem;
    border-radius: 3px;
    background: rgba(0, 221, 255, 0.12);
    border: 1px solid rgba(0, 221, 255, 0.25);
    color: var(--accent);
    font-size: 0.64rem;
  }

  .io-empty {
    padding: 0.65rem 0.75rem;
    border-radius: 4px;
    background: rgba(0, 0, 0, 0.14);
    font-size: 0.76rem;
    color: var(--muted);
  }

  .expand-io-btn {
    align-self: flex-start;
    margin-top: 0.15rem;
    padding: 0.25rem 0.55rem;
    border: 1px solid var(--line-2);
    border-radius: 3px;
    background: transparent;
    color: var(--accent);
    font-size: 0.7rem;
  }

  .expand-io-btn:hover {
    background: rgba(0, 221, 255, 0.08);
  }

  .tx-card-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.6rem 1rem;
    background: rgba(0, 0, 0, 0.14);
    border-top: 1px solid rgba(255, 255, 255, 0.05);
  }

  .tx-foot-meta {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
    font-size: 0.74rem;
  }

  .tx-foot-meta .sep {
    color: var(--line-2);
  }

  .tx-foot-pills {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-left: auto;
  }

  .tx-foot-pills a.val-pill:hover {
    filter: brightness(1.12);
    color: #fff;
    text-decoration: none;
  }

  @media (max-width: 860px) {
    .tx-card-body {
      grid-template-columns: minmax(0, 1fr);
    }

    .tx-mid-arrow {
      padding: 0.1rem 0;
      transform: rotate(90deg);
    }
  }
</style>
