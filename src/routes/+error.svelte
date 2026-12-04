<script>
  import { page } from '$app/state';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { withBase } from '$lib/paths.js';
</script>

<SeoHead
  title={`Error ${page.status} — Scruple Explorer`}
  description="The requested Scruple Explorer resource could not be found or is temporarily unavailable."
  noindex={true}
/>

<section class="container section">
  <div class="eyebrow">Error {page.status}</div>
  <h1 class="mt-2">{page.status === 404 ? 'Not found' : 'Something went wrong'}</h1>
  <p class="lede mt-2">
    {page.error?.message ?? 'The explorer could not complete this request.'}
  </p>

  <div class="panel mt-3">
    <div class="panel-body">
      <p class="mono tiny muted">Try one of these</p>
      <div class="inline mt-2">
        <a class="btn sm" href={withBase('/')}>Dashboard</a>
        <a class="btn sm" href={withBase('/blocks')}>Blocks</a>
        <a class="btn sm" href={withBase('/mempool')}>Mempool</a>
        <a class="btn sm" href={withBase('/about')}>About / setup</a>
      </div>
      <p class="note mt-3">
        If the node is unreachable, check <code>SCRUPLE_RPC_URL</code> and
        <code>SCRUPLE_COOKIE_FILE</code> in the explorer's <code>.env</code>, and confirm the
        node is running with its RPC bound to localhost.
      </p>
    </div>
  </div>
</section>

<style>
  .lede {
    max-width: 68ch;
    color: var(--ink-2);
    font-size: 1.05rem;
  }
</style>
