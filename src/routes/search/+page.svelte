<script>
  import ErrorNotice from '$lib/components/ErrorNotice.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();
</script>

<SeoHead
  title={data.query ? `Search “${data.query}” — Scruple Explorer` : 'Search — Scruple Explorer'}
  description="Search the Scruple (XSL / ℈) blockchain by block height, block hash, transaction ID, or Bech32m address."
  path={withBase('/search')}
  noindex={true}
/>

<section class="container section">
  <div class="eyebrow">Search · XSL</div>
  <h1 class="mt-2">Search</h1>
  <p class="lede mt-2">
    Results for <span class="mono accent">“{data.query}”</span>
  </p>

  {#if data.error}
    <div class="mt-3">
      <ErrorNotice
        title="Search failed"
        message={data.error}
        code={data.code}
        hints={[
          'Check that the node is running and the explorer .env points at its RPC endpoint.',
          'The explorer resolves block hashes first, then transaction IDs, then addresses.'
        ]}
        retryHref={`/search?q=${encodeURIComponent(data.query)}`}
      />
    </div>
  {:else}
    <div class="panel mt-3">
      <div class="panel-head">
        <div class="panel-title"><span class="dot"></span> No match</div>
      </div>
      <div class="panel-body">
        <p class="small">{data.message}</p>
        <div class="grid-2 mt-3">
          <div class="tip">
            <p class="mono tiny accent">Block</p>
            <p class="small muted">Enter a numeric height, e.g. <span class="mono">6</span>, or a 64-character block hash.</p>
          </div>
          <div class="tip">
            <p class="mono tiny accent">Transaction</p>
            <p class="small muted">Enter a 64-character txid. Confirmed lookups need <code>--txindex</code> on the node.</p>
          </div>
          <div class="tip">
            <p class="mono tiny accent">Address</p>
            <p class="small muted">Enter a Bech32m address (<span class="mono">xsl1…</span>, <span class="mono">txsl1…</span>, <span class="mono">dxsl1…</span>) or legacy <span class="mono">xsl1:</span> / <span class="mono">xsl2:</span> hex address.</p>
          </div>
          <div class="tip">
            <p class="mono tiny accent">Mempool</p>
            <p class="small muted">Browse <a class="accent-3" href={withBase('/mempool')}>unconfirmed transactions</a> or the <a class="accent-3" href={withBase('/blocks')}>latest blocks</a>.</p>
          </div>
        </div>
        <form class="retry-search mt-3" action={withBase('/search')} method="get" role="search">
          <label class="sr-only" for="q-retry">Search the Scruple chain</label>
          <input id="q-retry" class="input" name="q" type="search" placeholder="Block height, hash, txid, or address" value={data.query} />
          <button class="btn primary" type="submit">Search</button>
        </form>
      </div>
    </div>
  {/if}
</section>

<style>
  .lede {
    max-width: 66ch;
    color: var(--ink-2);
    font-size: 1rem;
  }

  h1 {
    font-size: clamp(2rem, 4vw, 3rem);
  }

  .tip {
    padding: 0.8rem 0.9rem;
    border: 1px solid var(--line);
    background: var(--panel-2);
    border-radius: 2px;
  }

  .tip p + p {
    margin-top: 0.4rem;
  }

  .retry-search {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .retry-search input {
    flex: 1 1 260px;
  }
</style>
