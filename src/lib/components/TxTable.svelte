<script>
  import HashLink from './HashLink.svelte';
  import {
    feeTextColor,
    formatBytes,
    formatFeeNumber,
    formatFeeRate,
    formatXsl
  } from '$lib/format.js';

  let { txs = [] } = $props();
</script>

{#if txs.length === 0}
  <div class="empty-state">
    <strong>No decoded transactions</strong>
    <p>This node build did not return a decoded transaction list for this block.</p>
  </div>
{:else}
  <div class="table-wrap">
    <table class="table">
      <thead>
        <tr>
          <th>Transaction</th>
          <th>Type</th>
          <th class="num">Inputs</th>
          <th class="num">Outputs</th>
          <th class="num">Fee</th>
          <th class="num">Size</th>
          <th class="num">Fee rate</th>
        </tr>
      </thead>
      <tbody>
        {#each txs as tx}
          <tr>
            <td><HashLink value={tx.txid} kind="tx" head={12} tail={8} /></td>
            <td>
              {#if tx.is_coinbase}
                <span class="badge gold">Coinbase</span>
              {:else}
                <span class="badge">Spend</span>
              {/if}
            </td>
            <td class="num">{tx.input_count}</td>
            <td class="num">{tx.output_count}</td>
            <td class="num">{tx.is_coinbase ? '—' : formatXsl(tx.fee)}</td>
            <td class="num">{formatBytes(tx.bytes)}</td>
            <td class="num mono" style={`color: ${tx.is_coinbase ? 'var(--dim)' : feeTextColor(tx.fee_per_byte)}`}>
              {tx.is_coinbase ? '—' : `${formatFeeNumber(tx.fee_per_byte)} gr/B`}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}
