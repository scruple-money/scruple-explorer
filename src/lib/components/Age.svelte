<script>
  import { onMount } from 'svelte';
  import { formatAge, formatDateTime } from '$lib/format.js';
  import { live } from '$lib/live.svelte.js';

  let { timestamp = null, dateOnly = false, relative = true } = $props();

  let mounted = $state(false);

  onMount(() => {
    mounted = true;
  });

  let absolute = $derived(formatDateTime(timestamp, { dateOnly }));
  let relativeText = $derived(formatAge(timestamp, live.now));
  let text = $derived(mounted && relative ? relativeText : absolute);
</script>

<span class="mono age" title={absolute}>{text}</span>

<style>
  .age {
    white-space: nowrap;
  }
</style>
