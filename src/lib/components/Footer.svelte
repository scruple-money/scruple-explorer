<script>
  import { formatCount } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { info = null } = $props();

  let network = $derived(info?.network ?? 'unknown');
  let height = $derived(info?.height ?? null);
  let txindex = $derived(info?.txindex ?? false);
</script>

<footer class="site-footer">
  <div class="container">
    <div class="top">
      <div class="brand-block">
        <span class="logo-cube" aria-hidden="true"></span>
        <div>
          <p class="name">Scruple Explorer</p>
          <p class="tag">XSL · post-quantum UTXO ledger</p>
          <p class="status">
            {network} · height {height === null ? '—' : formatCount(height)} · txindex
            {txindex ? 'on' : 'off'}
          </p>
        </div>
      </div>

      <div class="cols">
        <div>
          <p class="head">Explore</p>
          <a href={withBase('/')}>Dashboard</a>
          <a href={withBase('/blocks')}>Blocks</a>
          <a href={withBase('/mempool')}>Mempool</a>
          <a href={withBase('/analytics')}>Analytics</a>
          <a href={withBase('/about')}>About</a>
        </div>
        <div>
          <p class="head">Scruple</p>
          <a href="https://scruple.money" target="_blank" rel="noreferrer">Website ↗</a>
          <a href="https://docs.scruple.money" target="_blank" rel="noreferrer">Documentation ↗</a>
          <a href="https://scruple.money/spec/" target="_blank" rel="noreferrer">Protocol spec ↗</a>
          <a href="https://scruple.money/whitepaper/" target="_blank" rel="noreferrer">Whitepaper ↗</a>
          <a href="https://github.com/scruple-money" target="_blank" rel="noreferrer">GitHub ↗</a>
        </div>
        <div>
          <p class="head">This node</p>
          <p class="stat">RPC proxy</p>
          <p class="stat">cookie server-side</p>
          <p class="stat">1 XSL / block</p>
          <p class="stat">5 min target</p>
        </div>
      </div>
    </div>

    <div class="bottom">
      <p>
        Experimental software. Amounts are shown in XSL; 1 XSL = 100,000,000 grains.
        Fee guidance is derived from this node's local mempool, not a global estimator.
      </p>
      <p class="mono">Node in Rust · Explorer in SvelteKit</p>
    </div>
  </div>
</footer>

<style>
  .site-footer {
    margin-top: 2.5rem;
    border-top: 1px solid var(--line);
    background: var(--bg-2);
  }

  .top {
    display: grid;
    grid-template-columns: 1.1fr 1.4fr;
    gap: clamp(2rem, 5vw, 4rem);
    padding-block: 2rem;
    border-bottom: 1px solid var(--line);
  }

  .brand-block {
    display: flex;
    align-items: flex-start;
    gap: 0.9rem;
  }

  .logo-cube {
    position: relative;
    width: 22px;
    height: 22px;
    margin-top: 6px;
    background: linear-gradient(135deg, #2a8ce0, #007cfa);
    flex-shrink: 0;
  }

  .logo-cube::after {
    content: '';
    position: absolute;
    width: 22px;
    height: 5px;
    top: -5px;
    left: -3px;
    background: #4c9bff;
    transform: skew(40deg);
    transform-origin: top;
  }

  .logo-cube::before {
    content: '';
    position: absolute;
    width: 3px;
    height: 22px;
    top: -2px;
    left: -3px;
    background: #1f6fc4;
    transform: skewY(50deg);
    transform-origin: top;
  }

  .name {
    font-size: 1.15rem;
    font-weight: 600;
  }

  .tag {
    margin-top: 0.25rem;
    font-size: 0.68rem;
    color: var(--muted);
  }

  .status {
    margin-top: 0.55rem;
    font-family: var(--mono);
    font-size: 0.64rem;
    color: var(--dim);
    text-transform: uppercase;
  }

  .cols {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.5rem;
  }

  .head {
    margin-bottom: 0.55rem;
    font-size: 0.66rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .cols a,
  .cols .stat {
    display: block;
    padding-block: 0.16rem;
    font-size: 0.78rem;
    color: var(--ink-2);
  }

  .cols a:hover {
    color: var(--accent);
    text-decoration: none;
  }

  .cols .stat {
    font-family: var(--mono);
    font-size: 0.68rem;
    color: var(--muted);
  }

  .bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.5rem;
    flex-wrap: wrap;
    padding-block: 1rem;
    font-size: 0.72rem;
    color: var(--dim);
  }

  .bottom p {
    max-width: 62ch;
    line-height: 1.5;
  }

  .bottom .mono {
    font-size: 0.64rem;
  }

  @media (max-width: 900px) {
    .top {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 620px) {
    .cols {
      grid-template-columns: minmax(0, 1fr);
      gap: 1.2rem;
    }
  }
</style>
