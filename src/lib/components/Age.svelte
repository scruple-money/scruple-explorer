<script>
  import { onMount, onDestroy } from 'svelte';
  import { formatAge, formatDateTime } from '$lib/format.js';

  let { timestamp = null, dateOnly = false, relative = true } = $props();

  let mounted = $state(false);
  let now = $state(Date.now());
  let timer;

  onMount(() => {
    mounted = true;
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
    }, 30_000);
    return () => clearInterval(timer);
  });

  onDestroy(() => clearInterval(timer));

  let absolute = $derived(formatDateTime(timestamp, { dateOnly }));
  let relativeText = $derived(formatAge(timestamp, now));
  let text = $derived(mounted && relative ? relativeText : absolute);
</script>

<span class="mono age" title={absolute}>{text}</span>

<style>
  .age {
    white-space: nowrap;
  }
</style>
