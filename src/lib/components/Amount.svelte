<script>
  import { asBigInt, formatGrains, formatXsl } from '$lib/format.js';

  let { grains = null, unit = true, showGrains = false, signed = false } = $props();

  let value = $derived(asBigInt(grains));
  let text = $derived(formatXsl(grains, { unit }));
  let negative = $derived(signed && value !== null && value < 0n);
  let title = $derived(formatGrains(grains));
</script>

<span class="mono amount" class:red={negative} title={title}>
  {text}{#if showGrains && value !== null}<span class="sub">{title}</span>{/if}
</span>

<style>
  .amount {
    white-space: nowrap;
  }

  .sub {
    display: block;
    margin-top: 0.1rem;
    font-size: 0.58rem;
    color: var(--dim);
  }
</style>
