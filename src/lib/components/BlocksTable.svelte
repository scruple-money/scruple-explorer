<script>
  import Age from './Age.svelte';
  import { formatBytes, formatCount, MAX_BLOCK_BYTES } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { blocks = [], compact = false } = $props();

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
          <th>Timestamp</th>
          <th class="num">Transactions</th>
          <th>Size</th>
        </tr>
      </thead>
      <tbody>
        {#each blocks as block}
          <tr>
            <td>
              <a class="row-link" href={withBase(`/block/${block.height}`)}>{formatCount(block.height)}</a>
            </td>
            <td><Age timestamp={block.timestamp} /></td>
            <td class="num">{formatCount(block.tx_count)}</td>
            <td>
              <div class="progress" title={`${formatBytes(block.bytes)} of 1 MB`}>
                <div class="progress-bar" style={`width: ${sizePercent(block.bytes)}%`}></div>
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
  @media (max-width: 560px) {
    .blocks-table :global(th:nth-child(2)),
    .blocks-table :global(td:nth-child(2)) {
      display: none;
    }
  }
</style>
