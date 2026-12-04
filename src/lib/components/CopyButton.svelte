<script>
  import { onDestroy } from 'svelte';

  let { value = '', label = 'Copy', title = 'Copy to clipboard' } = $props();

  let copied = $state(false);
  let timer;

  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(area);
    }
  }

  async function copy() {
    if (!value) return;
    const text = String(value);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        fallbackCopy(text);
      }
      copied = true;
      clearTimeout(timer);
      timer = setTimeout(() => {
        copied = false;
      }, 1400);
    } catch {
      fallbackCopy(text);
      copied = true;
      clearTimeout(timer);
      timer = setTimeout(() => {
        copied = false;
      }, 1400);
    }
  }

  onDestroy(() => clearTimeout(timer));
</script>

<button
  class="copy-btn"
  class:copied
  type="button"
  title={copied ? 'Copied' : title}
  aria-label={copied ? 'Copied' : label}
  onclick={copy}
>
  {#if copied}
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  {:else}
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <rect x="5.5" y="5.5" width="8" height="8" rx="1" fill="none" stroke="currentColor" stroke-width="1.2" />
      <path d="M3 10.5V3.5A1.5 1.5 0 014.5 2h7" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
    </svg>
  {/if}
</button>
