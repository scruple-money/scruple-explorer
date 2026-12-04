<script>
  import CopyButton from './CopyButton.svelte';
  import { shortAddress, shortHash } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let {
    value = '',
    href = null,
    kind = null,
    head = 8,
    tail = 8,
    copy = true,
    full = false,
    label = null
  } = $props();

  let rawTarget = $derived(
    href ??
      (kind === 'block'
        ? `/block/${value}`
        : kind === 'tx'
          ? `/tx/${value}`
          : kind === 'address'
            ? `/address/${value}`
            : null)
  );
  let target = $derived(rawTarget ? withBase(rawTarget) : null);

  let display = $derived(
    full
      ? String(value ?? '')
      : kind === 'address'
        ? shortAddress(value, head + 2, tail)
        : shortHash(value, head, tail)
  );

  let title = $derived(label ?? String(value ?? ''));
</script>

<span class="hash-short">
  {#if target}
    <a class="hash" href={target} title={title}>{display}</a>
  {:else}
    <span class="hash" title={title}>{display}</span>
  {/if}
  {#if copy && value}
    <CopyButton value={value} label={`Copy ${kind ?? 'value'}`} />
  {/if}
</span>
