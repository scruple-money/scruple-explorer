<script>
  import { onMount, untrack } from 'svelte';
  import '../app.css';
  import Header from '$lib/components/Header.svelte';
  import Footer from '$lib/components/Footer.svelte';
  import { live } from '$lib/live.svelte.js';
  import { formatCount } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { data, children } = $props();

  $effect(() => {
    const info = data.info;
    const offline = data.offline;
    untrack(() => {
      live.seed(info, offline);
    });
  });

  onMount(() => {
    return live.start();
  });

  let currentInfo = $derived(live.info ?? data.info);
  let isOffline = $derived(live.info ? live.offline : data.offline);
</script>

<a class="skip" href="#main">Skip to content</a>
<Header
  info={currentInfo}
  offline={isOffline}
  liveStatus={live.status}
  flashBlock={live.flashBlock}
/>
<main id="main">
  {@render children()}
</main>
<Footer info={currentInfo} />

{#if live.flashBlock}
  <div class="block-toast-wrap" role="status" aria-live="polite">
    <a class="block-toast" href={withBase(`/block/${live.flashBlock.height}`)}>
      <span class="toast-cube" aria-hidden="true"></span>
      <span class="toast-body">
        <strong>New Block #{formatCount(live.flashBlock.height)}</strong>
        <span>mined · click to inspect</span>
      </span>
      <span class="toast-arrow" aria-hidden="true">→</span>
    </a>
  </div>
{/if}

<style>
  .block-toast-wrap {
    position: fixed;
    right: 1.25rem;
    bottom: 1.25rem;
    z-index: 120;
  }

  .block-toast {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.65rem 0.9rem;
    background: var(--panel);
    border: 1px solid rgba(0, 221, 255, 0.45);
    border-radius: 6px;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(0, 221, 255, 0.15);
    color: var(--ink);
    text-decoration: none;
    animation: toast-in 260ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  .block-toast:hover {
    background: var(--panel-3);
    border-color: var(--accent);
    color: var(--ink);
    text-decoration: none;
  }

  .toast-cube {
    width: 16px;
    height: 16px;
    border-radius: 2px;
    background: linear-gradient(135deg, #9339f4, #007cfa);
    box-shadow: 0 0 10px rgba(0, 221, 255, 0.45);
    flex-shrink: 0;
  }

  .toast-body {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }

  .toast-body strong {
    font-family: var(--mono);
    font-size: 0.78rem;
    color: var(--accent);
  }

  .toast-body span {
    font-size: 0.68rem;
    color: var(--muted);
  }

  .toast-arrow {
    color: var(--accent);
    font-size: 0.9rem;
    margin-left: 0.25rem;
  }

  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translateY(12px) scale(0.97);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
</style>
