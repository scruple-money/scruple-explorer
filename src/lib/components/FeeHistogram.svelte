<script>
  import { feeColor, formatBytes } from '$lib/format.js';

  let { histogram = null } = $props();

  let buckets = $derived(histogram?.buckets ?? []);
  let maxCount = $derived(Math.max(1, histogram?.maxCount ?? 1));
  let total = $derived(buckets.reduce((sum, bucket) => sum + bucket.count, 0));

  function bucketColor(bucket) {
    const mid = bucket.max === Infinity ? bucket.min : (bucket.min + bucket.max) / 2;
    return feeColor(mid);
  }
</script>

{#if total === 0}
  <div class="empty-state">
    <strong>No fee data</strong>
    <p>Fee buckets appear when the mempool has unconfirmed transactions.</p>
  </div>
{:else}
  <div class="histogram">
    {#each buckets as bucket}
      <div class="histogram-row">
        <span>{bucket.label}</span>
        <div class="histogram-track">
          {#if bucket.count > 0}
            <div
              class="histogram-fill"
              style={`width: ${Math.max(1, (bucket.count / maxCount) * 100)}%; background: ${bucketColor(bucket)}`}
            ></div>
          {/if}
        </div>
        <span class="count">{bucket.count}</span>
      </div>
    {/each}
  </div>
  <p class="tiny muted mt-2">
    {total} transaction{total === 1 ? '' : 's'} · {formatBytes(
      buckets.reduce((sum, bucket) => sum + bucket.bytes, 0)
    )} · fee rate in grains per byte
  </p>
{/if}
