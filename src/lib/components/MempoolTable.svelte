<script>
  import HashLink from './HashLink.svelte';
  import {
    feeTextColor,
    formatBytes,
    formatCount,
    formatFeeNumber,
    formatXsl
  } from '$lib/format.js';

  let { txs = [], compact = false, limit = null } = $props();

  let sorted = $derived(
    [...txs]
      .sort((a, b) => Number(b.fee_per_byte) - Number(a.fee_per_byte))
      .slice(0, limit ?? txs.length)
  );
</script>

{#if sorted.length === 0}
  <div class="empty-state">
    <strong>Mempool is empty</strong>
    <p>No unconfirmed transactions are waiting on this node.</p>
  </div>
{:else}
  <div class="table-wrap">
    <table class="table">
      <thead>
        <tr>
          <th>Transaction</th>
          <th class="num">Fee rate</th>
          <th class="num">Fee</th>
          <th class="num">Size</th>
          {#if !compact}
            <th class="num">In / Out</th>
          {/if}
        </tr>
      </thead>
      <tbody>
        {#each sorted as tx}
          <tr>
            <td><HashLink value={tx.txid} kind="tx" head={10} tail={8} /></td>
            <td class="num mono" style={`color: ${feeTextColor(tx.fee_per_byte)}`}>
              {formatFeeNumber(tx.fee_per_byte)} gr/B
            </td>
            <td class="num">{formatXsl(tx.fee)}</td>
            <td class="num">{formatBytes(tx.bytes)}</td>
            {#if !compact}
              <td class="num">{formatCount(tx.inputs)} / {formatCount(tx.outputs)}</td>
            {/if}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}
