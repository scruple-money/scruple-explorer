<script>
  import { untrack } from 'svelte';
  import BlocksTable from '$lib/components/BlocksTable.svelte';
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { live } from '$lib/live.svelte.js';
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
  let highlightHeights = $state(new Set());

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
    const prevTop = blocks[0]?.height ?? null;
    refreshing = true;
    try {
      const response = await fetch(withBase(`/api/blocks?count=${COUNT}`), {
        headers: { accept: 'application/json' },
        cache: 'no-store'
      });
      const body = await response.json();
      if (!response.ok) {
        error = body.error ?? 'Could not refresh blocks.';
        code = body.code ?? 'error';
      } else {
        const added = new Set();
        if (prevTop !== null) {
          for (const b of body.blocks ?? []) {
            if (Number(b.height) > Number(prevTop)) added.add(Number(b.height));
          }
        }
        blocks = body.blocks;
        tip = body.tip;
        start = body.start;
        end = body.end;
        olderBefore = body.olderBefore;
        newerAfter = body.newerAfter;
        error = null;
        code = null;
        if (added.size > 0) {
          highlightHeights = added;
          setTimeout(() => {
            highlightHeights = new Set();
          }, 3_500);
        }
      }
    } catch (err) {
      error = err?.message ?? 'Could not refresh blocks.';
      code = 'network';
    } finally {
      refreshing = false;
    }
  }

  // Push-driven instant refresh when on the tip window
  let seenBlockSeq = untrack(() => live.blockSeq);
  $effect(() => {
    const seq = live.blockSeq;
    if (seq !== seenBlockSeq) {
      seenBlockSeq = seq;
      if (data.autoRefresh && document.visibilityState === 'visible') {
        refresh();
      }
    }
  });
</script>

<SeoHead
  title="Blocks — Scruple Explorer"
  description="Browse recent Scruple (XSL / ℈) blocks — 5-minute RandomX proof-of-work intervals with fixed 1 XSL block subsidy and per-block LWMA difficulty."
  path={withBase('/blocks')}
/>

<section class="container section">
  <div class="mp-title-bar">
    <div class="mp-title-left">
      <h1>Blocks</h1>
      {#if tip !== null}
        <span class="mono small muted">
          tip #{formatCount(tip)} · showing {formatCount(start)}–{formatCount(end)}
        </span>
      {/if}
    </div>
    <div class="mp-title-actions">
      <a class="btn sm ghost" href={withBase('/blocks')}>Latest</a>
      <button class="btn sm" type="button" onclick={refresh} disabled={refreshing}>
        {refreshing ? 'Syncing…' : 'Refresh'}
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
    <div class="box">
      <div class="box-title">
        <span>Block window</span>
        <span class="pill">
          <span
            class="live-dot"
            class:offline={live.offline}
            class:reconnecting={live.status === 'reconnecting'}
          ></span>
          {data.autoRefresh ? 'live' : 'historical window'}
        </span>
      </div>
      <BlocksTable {blocks} {highlightHeights} />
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
        <span class="status mono">
          {#if tip !== null}
            heights {formatCount(start)}–{formatCount(end)} of {formatCount(tip)}
          {:else}
            no chain data
          {/if}
        </span>
      </div>
    </div>

    <div class="note mt-2">
      Every Scruple block is a 5-minute RandomX proof-of-work interval with a fixed 1 XSL subsidy.
      New blocks appear here automatically via live stream when viewing the latest window.
    </div>
  {/if}
</section>
