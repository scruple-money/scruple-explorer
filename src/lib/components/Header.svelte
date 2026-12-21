<script>
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import { formatCount } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { info = null, offline = false, liveStatus = 'live', flashBlock = null } = $props();

  let open = $state(false);
  let searchInput = $state();
  let mobileSearchInput = $state();

  const links = [
    { href: '/', label: 'Dashboard', icon: 'gauge' },
    { href: '/blocks', label: 'Blocks', icon: 'blocks' },
    { href: '/mempool', label: 'Mempool', icon: 'mempool' },
    { href: '/analytics', label: 'Analytics', icon: 'analytics' },
    { href: '/ecosystem', label: '3D Ecosystem', icon: 'ecosystem' },
    { href: '/about', label: 'About', icon: 'info' },
    { href: 'https://docs.scruple.money', label: 'Documentation', icon: 'docs', external: true },
    { href: 'https://scruple.money', label: 'Website', icon: 'globe', external: true }
  ];

  let path = $derived(page.url.pathname);
  let relPath = $derived(base && path.startsWith(base) ? path.slice(base.length) || '/' : path);
  let network = $derived(info?.network ?? 'unknown');
  let networkClass = $derived(
    network === 'mainnet'
      ? 'mainnet'
      : network === 'testnet'
        ? 'testnet'
        : network === 'devnet'
          ? 'devnet'
          : 'unknown'
  );
  let height = $derived(info?.height ?? null);
  let mempoolLen = $derived(info?.mempool_len ?? null);
  let isReconnecting = $derived(!offline && liveStatus === 'reconnecting');
  let liveLabel = $derived(
    offline ? 'offline' : isReconnecting ? 'syncing' : 'live'
  );

  function isActive(href) {
    if (href === '/') return relPath === '/';
    if (href === '/blocks') return relPath === '/blocks' || relPath.startsWith('/block/');
    return relPath.startsWith(href);
  }

  function close() {
    open = false;
  }

  function onkeydown(event) {
    if (event.key !== '/') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    event.preventDefault();
    (searchInput ?? mobileSearchInput)?.focus();
  }
</script>

<svelte:window onkeydown={onkeydown} />

<header class="site-header">
  <div class="bar">
    <a class="brand" href={withBase('/')} aria-label="Scruple Explorer home" onclick={close}>
      <span class="logo-cube" aria-hidden="true"></span>
      <span class="brand-text">
        <span class="name">scruple</span>
        <span class="kind">explorer</span>
      </span>
    </a>

    <nav class="nav" aria-label="Primary">
      {#each links as link}
        <a
          href={link.external ? link.href : withBase(link.href)}
          class:active={!link.external && isActive(link.href)}
          class:external={link.external}
          target={link.external ? '_blank' : undefined}
          rel={link.external ? 'noopener noreferrer' : undefined}
          aria-current={!link.external && isActive(link.href) ? 'page' : undefined}
          aria-label={link.external ? `${link.label} (opens in a new tab)` : link.label}
          title={link.label}
        >
          {#if link.icon === 'gauge'}
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <path d="M4 18a8 8 0 1 1 16 0" stroke-linecap="round" />
              <path d="M12 14l4-4" stroke-linecap="round" />
              <circle cx="12" cy="14" r="1.4" fill="currentColor" stroke="none" />
            </svg>
          {:else if link.icon === 'blocks'}
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <rect x="4" y="12" width="7" height="7" rx="1" />
              <rect x="13" y="12" width="7" height="7" rx="1" />
              <rect x="8.5" y="5" width="7" height="7" rx="1" />
            </svg>
          {:else if link.icon === 'mempool'}
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <path d="M3 8h13l-3-3M21 16H8l3 3" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          {:else if link.icon === 'analytics'}
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <path d="M4 19h16M7 15l3.5-4 3 2.5L18 8" stroke-linecap="round" stroke-linejoin="round" />
              <circle cx="7" cy="15" r="1.2" fill="currentColor" stroke="none" />
              <circle cx="10.5" cy="11" r="1.2" fill="currentColor" stroke="none" />
              <circle cx="13.5" cy="13.5" r="1.2" fill="currentColor" stroke="none" />
              <circle cx="18" cy="8" r="1.2" fill="currentColor" stroke="none" />
            </svg>
          {:else if link.icon === 'ecosystem'}
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <circle cx="12" cy="12" r="4.2" />
              <ellipse cx="12" cy="12" rx="9.5" ry="4.2" transform="rotate(-24 12 12)" />
              <circle cx="18.6" cy="8.2" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="5.8" cy="15.8" r="1.2" fill="currentColor" stroke="none" />
            </svg>
          {:else if link.icon === 'docs'}
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v18H7.5A2.5 2.5 0 0 1 5 17.5z" stroke-linejoin="round" />
              <path d="M5 17.5A2.5 2.5 0 0 1 7.5 15H19M9 6h6M9 9h6" stroke-linecap="round" />
            </svg>
          {:else if link.icon === 'globe'}
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" stroke-linecap="round" />
            </svg>
          {:else}
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 8h.01" stroke-linecap="round" />
            </svg>
          {/if}
        </a>
      {/each}
    </nav>

    <div class="header-right">
      <span class="net-badge {networkClass}">{offline ? 'offline' : network}</span>
      <span class="live-pill" title="Real-time node stream status">
        <span class="live-dot" class:offline class:reconnecting={isReconnecting}></span>
        <span>{liveLabel}</span>
      </span>
      <a
        class="header-stat mono"
        class:height-flash={Boolean(flashBlock)}
        href={height !== null ? withBase(`/block/${height}`) : withBase('/blocks')}
        title="Current chain height"
      >
        <span class="stat-label">height</span>
        <strong>{height === null ? '—' : formatCount(height)}</strong>
      </a>
      <a
        class="header-stat mono"
        href={withBase('/mempool')}
        title="Mempool transactions"
      >
        <span class="stat-label">mempool</span>
        <strong>{mempoolLen === null ? '—' : formatCount(mempoolLen)}</strong>
      </a>

      <form class="search" action={withBase('/search')} method="get" role="search">
        <label class="sr-only" for="q-desktop">Search the Scruple chain</label>
        <input
          id="q-desktop"
          bind:this={searchInput}
          name="q"
          type="search"
          placeholder="Search block, tx, address…"
          autocomplete="off"
          spellcheck="false"
        />
        <button type="submit" aria-label="Search">
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
            <circle cx="6.5" cy="6.5" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6" />
            <path d="M10 10l4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </button>
        <span class="kbd" aria-hidden="true">/</span>
      </form>

      <button
        class="menu-btn"
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label="Toggle menu"
        onclick={() => (open = !open)}
      >
        <span class="menu-icon" class:is-open={open} aria-hidden="true"></span>
      </button>
    </div>
  </div>

  {#if open}
    <div class="mobile" id="mobile-menu">
      <form class="mobile-search" action={withBase('/search')} method="get" role="search">
        <label class="sr-only" for="q-mobile">Search the Scruple chain</label>
        <input
          id="q-mobile"
          bind:this={mobileSearchInput}
          name="q"
          type="search"
          placeholder="Block height, hash, txid, or address"
          autocomplete="off"
          spellcheck="false"
        />
        <button class="btn primary" type="submit">Search</button>
      </form>
      <nav aria-label="Mobile">
        {#each links as link}
          <a
            href={link.external ? link.href : withBase(link.href)}
            class:active={!link.external && isActive(link.href)}
            target={link.external ? '_blank' : undefined}
            rel={link.external ? 'noopener noreferrer' : undefined}
            onclick={close}
          >
            {link.label}{#if link.external}<span class="ext" aria-hidden="true">↗</span>{/if}
          </a>
        {/each}
      </nav>
      <div class="mobile-meta">
        <span>{offline ? 'offline' : network}</span>
        <span>height {height === null ? '—' : formatCount(height)}</span>
        <span>mempool {mempoolLen === null ? '—' : formatCount(mempoolLen)}</span>
      </div>
    </div>
  {/if}
</header>

<style>
  .site-header {
    position: sticky;
    top: 0;
    z-index: 100;
    background: var(--bg-2);
    border-bottom: 1px solid var(--line);
    box-shadow: 0 2px 14px rgba(0, 0, 0, 0.5);
  }

  .bar {
    display: flex;
    align-items: center;
    gap: 1rem;
    max-width: var(--max);
    margin: 0 auto;
    min-height: var(--header-h);
    padding: 0 var(--gutter);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-shrink: 0;
    color: var(--ink);
  }

  .brand:hover {
    color: var(--ink);
    text-decoration: none;
  }

  .logo-cube {
    position: relative;
    width: 22px;
    height: 22px;
    margin-top: 6px;
    border-radius: 1px;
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

  .brand-text {
    display: flex;
    flex-direction: column;
    line-height: 1;
  }

  .name {
    font-size: 1.28rem;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--ink);
  }

  .kind {
    margin-top: 0.2rem;
    font-size: 0.55rem;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--accent);
  }

  .nav {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    margin-left: 0.5rem;
  }

  .nav a {
    position: relative;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 4px;
    color: var(--ink-2);
    transition: background 120ms ease, color 120ms ease;
  }

  .nav a.external::after {
    content: '↗';
    position: absolute;
    top: 4px;
    right: 5px;
    font-size: 0.48rem;
    line-height: 1;
    color: var(--accent);
    opacity: 0.75;
  }

  .nav a:hover {
    background: rgba(255, 255, 255, 0.06);
    color: var(--ink);
    text-decoration: none;
  }

  .nav a.active {
    background: var(--purple);
    color: #fff;
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    margin-left: auto;
    min-width: 0;
  }

  .net-badge {
    padding: 0.16rem 0.45rem;
    border-radius: 3px;
    font-size: 0.68rem;
    font-weight: 500;
    color: #fff;
    background: #272f4e;
    white-space: nowrap;
  }

  .net-badge.mainnet {
    background: var(--purple);
  }

  .net-badge.testnet {
    background: #1d486f;
  }

  .net-badge.devnet {
    background: #2f6f5e;
  }

  .net-badge.unknown {
    background: #4a4a4a;
  }

  .live-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.7rem;
    color: var(--muted);
    white-space: nowrap;
  }

  .header-stat {
    display: inline-flex;
    align-items: baseline;
    gap: 0.3rem;
    padding: 0.2rem 0.45rem;
    border-radius: 3px;
    font-size: 0.7rem;
    color: var(--muted);
    white-space: nowrap;
    text-decoration: none;
    transition: background 180ms ease, color 180ms ease;
  }

  .header-stat:hover {
    background: rgba(255, 255, 255, 0.05);
    color: var(--ink);
    text-decoration: none;
  }

  .header-stat strong {
    color: var(--ink-2);
    font-weight: 600;
  }

  .header-stat.height-flash {
    background: rgba(0, 221, 255, 0.16);
  }

  .header-stat.height-flash strong {
    color: var(--accent);
  }

  .stat-label {
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-size: 0.6rem;
    color: var(--dim);
  }

  .search {
    position: relative;
    display: flex;
    align-items: center;
    flex: 1 1 240px;
    max-width: 360px;
  }

  .search input {
    width: 100%;
    min-height: 34px;
    padding: 0.4rem 3.1rem 0.4rem 0.7rem;
    border: 1px solid var(--line-2);
    border-radius: var(--radius);
    background: #1c2130;
    color: var(--ink);
    font-size: 0.76rem;
    outline: none;
    transition: border-color 120ms ease, box-shadow 120ms ease;
  }

  .search input::placeholder {
    color: var(--dim);
  }

  .search input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px rgba(0, 221, 255, 0.12);
  }

  .search button {
    position: absolute;
    right: 1.55rem;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--muted);
  }

  .search button:hover {
    color: var(--accent);
  }

  .kbd {
    position: absolute;
    right: 0.4rem;
    display: grid;
    place-items: center;
    width: 16px;
    height: 18px;
    border: 1px solid var(--line-2);
    border-radius: 2px;
    font-family: var(--mono);
    font-size: 0.55rem;
    color: var(--dim);
  }

  .menu-btn {
    display: none;
    place-items: center;
    width: 38px;
    height: 38px;
    padding: 0;
    border: 1px solid var(--line-2);
    border-radius: 4px;
    background: transparent;
    color: var(--ink-2);
  }

  .menu-icon {
    position: relative;
    display: block;
    width: 16px;
    height: 9px;
  }

  .menu-icon::before,
  .menu-icon::after {
    content: '';
    position: absolute;
    left: 0;
    width: 16px;
    height: 1.5px;
    background: currentColor;
    transition: transform 160ms ease, top 160ms ease;
  }

  .menu-icon::before {
    top: 1px;
  }

  .menu-icon::after {
    top: 7px;
  }

  .menu-icon.is-open::before {
    top: 4px;
    transform: rotate(45deg);
  }

  .menu-icon.is-open::after {
    top: 4px;
    transform: rotate(-45deg);
  }

  .mobile {
    border-top: 1px solid var(--line);
    background: var(--bg-2);
    padding: 1rem var(--gutter) 1.25rem;
  }

  .mobile-search {
    display: flex;
    gap: 0.5rem;
  }

  .mobile-search input {
    flex: 1;
    min-width: 0;
    min-height: 38px;
    padding: 0.5rem 0.7rem;
    border: 1px solid var(--line-2);
    border-radius: var(--radius);
    background: #1c2130;
    color: var(--ink);
    font-size: 0.8rem;
    outline: none;
  }

  .mobile-search input:focus {
    border-color: var(--accent);
  }

  .mobile nav {
    display: flex;
    flex-direction: column;
    margin-top: 0.75rem;
  }

  .mobile nav a {
    display: flex;
    align-items: center;
    padding: 0.7rem 0.25rem;
    border-bottom: 1px solid var(--line);
    font-size: 1rem;
    color: var(--ink-2);
  }

  .mobile nav a.active {
    color: var(--accent);
  }

  .mobile nav a .ext {
    margin-left: 0.35rem;
    color: var(--accent);
    font-size: 0.72rem;
  }

  .mobile-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    margin-top: 0.85rem;
    font-size: 0.68rem;
    color: var(--dim);
    text-transform: uppercase;
  }

  @media (max-width: 1180px) {
    .header-stat {
      display: none;
    }
  }

  @media (max-width: 980px) {
    .nav,
    .search {
      display: none;
    }

    .menu-btn {
      display: grid;
    }
  }

  @media (max-width: 560px) {
    .net-badge,
    .live-pill {
      display: none;
    }

    .name {
      font-size: 1.1rem;
    }
  }
</style>
