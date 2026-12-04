<script>
  import { withBase } from '$lib/paths.js';

  let {
    title = 'Node unavailable',
    message = '',
    hints = [],
    code = null,
    retryHref = null
  } = $props();
</script>

<div class="error-box" role="alert">
  <div class="inline" style="justify-content: space-between">
    <h3>{title}</h3>
    {#if code}<span class="badge red">{code}</span>{/if}
  </div>
  {#if message}
    <p class="mt-1">{message}</p>
  {/if}
  {#if hints.length > 0}
    <ul class="hints mt-2">
      {#each hints as hint}
        <li>{hint}</li>
      {/each}
    </ul>
  {/if}
  {#if retryHref}
    <div class="mt-2">
      <a class="btn sm" href={withBase(retryHref)}>Retry</a>
    </div>
  {/if}
</div>

<style>
  .hints {
    margin: 0;
    padding-left: 1.1rem;
    color: var(--ink-2);
    font-size: 0.8125rem;
    line-height: 1.6;
  }

  .hints li + li {
    margin-top: 0.25rem;
  }
</style>
