<script>
  import { withBase } from '$lib/paths.js';

  let { label = '', value = '—', sub = '', tone = '', href = null } = $props();

  let className = $derived(
    `stat-card${tone ? ` ${tone}` : ''}`
  );
</script>

<svelte:element this={href ? 'a' : 'div'} class={className} href={href ? withBase(href) : undefined}>
  <div class="label">{label}</div>
  <div class="value">{value}</div>
  {#if sub}
    <div class="sub">{sub}</div>
  {/if}
</svelte:element>
