<script>
  import HashLink from './HashLink.svelte';
  import { formatXsl } from '$lib/format.js';

  let { inputs = [], outputs = [], coinbase = false } = $props();

  function amountText(amount) {
    return amount === null || amount === undefined ? '—' : formatXsl(amount);
  }
</script>

<div class="tx-flow">
  <div class="flow-side">
    <div class="flow-head">
      <span>Inputs</span>
      <span class="flow-count">{inputs.length}</span>
    </div>
    <div class="flow-list">
      {#if inputs.length === 0}
        <div class="flow-empty">
          {coinbase ? 'Coinbase · new issuance' : 'No decoded inputs'}
        </div>
      {:else}
        {#each inputs as input, index}
          <div class="flow-item">
            <span class="flow-index">#{index}</span>
            <span class="flow-amount">{amountText(input.amount)}</span>
            {#if input.address}
              <HashLink value={input.address} kind="address" head={8} tail={6} copy={false} />
            {:else}
              <span class="dim tiny">unresolved</span>
            {/if}
          </div>
        {/each}
      {/if}
    </div>
  </div>

  <div class="flow-arrow" aria-hidden="true">
    <span>→</span>
  </div>

  <div class="flow-side outputs">
    <div class="flow-head">
      <span>Outputs</span>
      <span class="flow-count">{outputs.length}</span>
    </div>
    <div class="flow-list">
      {#if outputs.length === 0}
        <div class="flow-empty">No decoded outputs</div>
      {:else}
        {#each outputs as output}
          <div class="flow-item">
            <span class="flow-index">#{output.index}</span>
            <span class="flow-amount">{amountText(output.amount)}</span>
            {#if output.address}
              <HashLink value={output.address} kind="address" head={8} tail={6} copy={false} />
            {:else}
              <span class="dim tiny">unresolved</span>
            {/if}
          </div>
        {/each}
      {/if}
    </div>
  </div>
</div>

<style>
  .tx-flow {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 48px minmax(0, 1fr);
    align-items: stretch;
    gap: 0.5rem;
  }

  .flow-side {
    border: 1px solid var(--line);
    border-radius: 3px;
    background: var(--panel-2);
    padding: 0.55rem;
    min-width: 0;
  }

  .flow-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 0.4rem;
    margin-bottom: 0.4rem;
    border-bottom: 1px solid var(--line);
    font-size: 0.68rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .flow-count {
    font-family: var(--mono);
    color: var(--ink-2);
  }

  .flow-list {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    max-height: 240px;
    overflow-y: auto;
  }

  .flow-item {
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr);
    align-items: center;
    gap: 0.4rem;
    padding: 0.3rem 0.35rem;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.02);
    min-width: 0;
  }

  .flow-item:hover {
    background: rgba(255, 255, 255, 0.05);
  }

  .flow-index {
    font-family: var(--mono);
    font-size: 0.56rem;
    color: var(--dim);
  }

  .flow-amount {
    font-family: var(--mono);
    font-size: 0.66rem;
    color: var(--ink);
    white-space: nowrap;
  }

  .flow-item :global(.hash-short) {
    min-width: 0;
  }

  .flow-item :global(a.hash) {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.62rem;
  }

  .flow-empty {
    padding: 1rem 0.5rem;
    text-align: center;
    font-size: 0.7rem;
    color: var(--muted);
  }

  .flow-arrow {
    display: grid;
    place-items: center;
    color: var(--accent);
    font-size: 1.3rem;
  }

  @media (max-width: 760px) {
    .tx-flow {
      grid-template-columns: minmax(0, 1fr);
    }

    .flow-arrow {
      transform: rotate(90deg);
      padding: 0.2rem 0;
    }
  }
</style>
