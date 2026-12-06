<script>
  import Age from './Age.svelte';
  import HashLink from './HashLink.svelte';
  import { formatBytes, formatCount, MAX_BLOCK_BYTES } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { blocks = [], compact = false, highlightHeights = new Set() } = $props();

  function sizePercent(bytes) {
    const n = Number(bytes) || 0;
    return Math.min(100, Math.max(0, (n / MAX_BLOCK_BYTES) * 100));
  }
</script>

{#if blocks.length === 0}
  <div class="empty-state">
    <strong>No blocks</strong>
    <p>The node did not return any blocks for this window.</p>
  </div>
{:else}
  <div class="table-wrap">
    <table class="table blocks-table">
      <thead>
        <tr>
          <th>Height</th>
          {#if !compact}
            <th class="hash-col">Hash</th>
          {/if}
          <th>Timestamp</th>
          <th class="num">Transactions</th>
          <th>Size</th>
        </tr>
      </thead>
      <tbody>
        {#each blocks as block (block.height)}
          <tr class:flash-new={highlightHeights.has(Number(block.height))}>
            <td>
              <a class="row-link strong-height" href={withBase(`/block/${block.height}`)}>
                {formatCount(block.height)}
              </a>
            </td>
            {#if !compact}
              <td class="hash-col">
                {#if block.hash}
                  <HashLink value={block.hash} kind="block" head={8} tail={8} />
                {:else}
                  <span class="muted">—</span>
                {/if}
              </td>
            {/if}
            <td><Age timestamp={block.timestamp} /></td>
            <td class="num mono">{formatCount(block.tx_count)}</td>
            <td>
              <div class="progress" title={`${formatBytes(block.bytes)} of 1 MB`}>
                <div class="progress-bar" style={`width: ${Math.max(1.5, sizePercent(block.bytes))}%`}></div>
                <span class="progress-text">{formatBytes(block.bytes)}</span>
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .strong-height {
    font-weight: 600;
  }

  @media (max-width: 720px) {
    .hash-col {
      display: none;
    }
  }

  @media (max-width: 560px) {
    .blocks-table :global(th:nth-child(3)),
    .blocks-table :global(td:nth-child(3)) {
      display: none;
    }
  }
</style>
