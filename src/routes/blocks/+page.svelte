<script>
  import { onMount, untrack } from 'svelte';
  import BlocksTable from '$lib/components/BlocksTable.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { formatCount } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();

  let blocks = $state(untrack(() => data.blocks));
  let tip = $state(untrack(() => data.tip));
  let start = $state(untrack(() => data.start));
  let end = $state(untrack(() => data.end));
  let olderBefore = $state(untrack(() => data.olderBefore));
  let newerAfter = $state(untrack(() => data.newerAfter));
  let error = $state(untrack(() => data.error));
  let code = $state(untrack(() => data.code));
  let refreshing = $state(false);

  $effect(() => {
    blocks = data.blocks;
    tip = data.tip;
    start = data.start;
    end = data.end;
    olderBefore = data.olderBefore;
    newerAfter = data.newerAfter;
    error = data.error;
    code = data.code;
  });

  const COUNT = 20;

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      const response = await fetch(withBase(`/api/blocks?count=${COUNT}`), {
        headers: { accept: 'application/json' }
      });
      const body = await response.json();
      if (!response.ok) {
        error = body.error ?? 'Could not refresh blocks.';
        code = body.code ?? 'error';
      } else {
        blocks = body.blocks;
        tip = body.tip;
        start = body.start;
        end = body.end;
        olderBefore = body.olderBefore;
        newerAfter = body.newerAfter;
        error = null;
        code = null;
      }
    } catch (err) {
      error = err?.message ?? 'Could not refresh blocks.';
      code = 'network';
    } finally {
      refreshing = false;
    }
  }

  onMount(() => {
    if (!data.autoRefresh) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 20_000);
    return () => clearInterval(timer);
  });
</script>

<SeoHead
  title="Blocks — Scruple Explorer"
  description="Browse recent Scruple (XSL / ℈) blocks — 5-minute RandomX proof-of-work intervals with fixed 1 XSL block subsidy and per-block LWMA difficulty."
  path={withBase('/blocks')}
/>

<section class="container section">
  <div class="page-head">
    <div>
      <h1>Blocks</h1>
      <p class="lede">
        Every Scruple block is a 5-minute RandomX proof-of-work interval with a fixed one-XSL
        subsidy. Browse the active chain from tip downwards.
      </p>
    </div>
    <div class="head-actions">
      {#if tip !== null}
        <span class="mono tiny muted">tip {formatCount(tip)} · window {formatCount(start)}–{formatCount(end)}</span>
      {/if}
      <a class="btn sm ghost" href={withBase('/blocks')}>Latest</a>
      <button class="btn sm" type="button" onclick={refresh} disabled={refreshing}>
        {refreshing ? 'Refreshing…' : 'Refresh'}
      </button>
    </div>
  </div>

  {#if error}
    <ErrorNotice
      title="Could not load blocks"
      message={error}
      code={code}
      hints={[
        'Check that the node is running and the explorer .env points at its RPC endpoint.',
        'The explorer reads the node cookie server-side from <data-dir>/.cookie.'
      ]}
      retryHref="/blocks"
    />
  {:else}
    <div class="box mt-2">
      <div class="box-title">
        <span>Block window</span>
        <span class="pill"><span class="live-dot"></span> live</span>
      </div>
      <BlocksTable {blocks} />
      <div class="pagination mt-2">
        {#if newerAfter !== null}
          <a class="btn sm" href={withBase(`/blocks?after=${newerAfter}&count=${COUNT}`)}>← Newer</a>
        {:else}
          <span class="btn sm" aria-disabled="true" style="opacity: .45">← Newer</span>
        {/if}
        {#if olderBefore !== null}
          <a class="btn sm" href={withBase(`/blocks?before=${olderBefore}&count=${COUNT}`)}>Older →</a>
        {:else}
          <span class="btn sm" aria-disabled="true" style="opacity: .45">Older →</span>
        {/if}
        <span class="status">
          {#if tip !== null}
            heights {formatCount(start)}–{formatCount(end)} of {formatCount(tip)}
          {:else}
            no chain data
          {/if}
        </span>
      </div>
    </div>

    <div class="note mt-2">
      The explorer requests a header window from the node and renders it newest-first.
      On nodes that predate <code>get_headers</code>, it falls back to individual
      <code>get_block</code> calls.
    </div>
  {/if}
</section>

<style>
  .page-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1.5rem;
    flex-wrap: wrap;
  }

  .lede {
    margin-top: 0.6rem;
    max-width: 68ch;
    color: var(--muted);
    font-size: 0.85rem;
    line-height: 1.55;
  }

  .head-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
</style>
