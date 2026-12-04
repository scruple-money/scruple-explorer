<script>
  import Age from './Age.svelte';
  import {
    feeColor,
    formatBytes,
    formatCount,
    formatFeeNumber,
    formatMb,
    formatXsl,
    shadeHex
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { chain = null, info = null, onRefresh = null, refreshing = false } = $props();

  let pendingBlocks = $derived(chain?.pendingBlocks ?? []);
  let confirmedBlocks = $derived(chain?.confirmedBlocks ?? []);
  let pendingTxCount = $derived(
    pendingBlocks.reduce((sum, block) => sum + Number(block.tx_count || 0), 0)
  );
  let pendingBytes = $derived(
    pendingBlocks.reduce((sum, block) => sum + Number(block.bytes || 0), 0)
  );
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

  function minedStyle(block) {
    const rate = Number(block?.fee_rate) || 0;
    const base = rate > 0 ? feeColor(rate) : '#232838';
    const top = rate > 0 ? shadeHex(base, 1.32) : '#2c3448';
    const side = rate > 0 ? shadeHex(base, 0.66) : '#191c27';
    return `--cube-bg: ${base}; --cube-top: ${top}; --cube-side: ${side};`;
  }

  function pendingStyle(block) {
    const txs = Array.isArray(block?.txs) ? block.txs : [];
    if (txs.length === 0) {
      return '--cube-bg: #403834; --cube-top: #554b45; --cube-side: #2d2825;';
    }
    const rates = txs
      .map((tx) => Number(tx.fee_per_byte) || 0)
      .sort((a, b) => a - b);
    const min = rates[0] ?? 0;
    const max = rates[rates.length - 1] ?? min;
    return `--cube-bg: linear-gradient(90deg, ${feeColor(min)}, ${feeColor(max)}); --cube-top: #554b45; --cube-side: #2d2825;`;
  }

  function pendingFeeSpan(block) {
    const txs = Array.isArray(block?.txs) ? block.txs : [];
    if (txs.length === 0) return 'empty';
    const rates = txs.map((tx) => Number(tx.fee_per_byte) || 0);
    const min = Math.min(...rates);
    const max = Math.max(...rates);
    if (min === max) return `${formatFeeNumber(max)} gr/B`;
    return `${formatFeeNumber(min)}–${formatFeeNumber(max)}`;
  }

  function feeTitle(block) {
    if (block?.total_fees === null || block?.total_fees === undefined) {
      return 'Fee data unavailable';
    }
    return `${formatXsl(block.total_fees)} in fees`;
  }
</script>

<div class="chain-panel">
  <div class="chain-head">
    <div class="chain-title">
      <div class="chain-eyebrow">Live chain</div>
      <h2>Mempool blocks <span class="flow">→</span> mined blocks</h2>
    </div>
    <div class="chain-actions">
      <span class="net-badge {networkClass}">{network}</span>
      <span class="pill"><span class="live-dot"></span> live</span>
      <a class="btn sm ghost" href={withBase('/mempool')}>Mempool</a>
      {#if onRefresh}
        <button class="btn sm" type="button" onclick={onRefresh} disabled={refreshing}>
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      {/if}
    </div>
  </div>

  <p class="chain-sub">
    Pending cubes are projected from this node's mempool into 1 MB blocks by fee rate.
    Mined cubes run newest to oldest. Cube colour reflects fee rate, green (low) to red (high).
    Click any cube to inspect its transactions.
  </p>

  <div class="chain-scroll-wrap">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="chain-scroll" role="region" aria-label="Live chain visualization" tabindex="0">
      <div class="chain-rail">
        <div class="chain-group">
          <div class="group-label">
            <span class="group-title">Pending</span>
            <span class="group-meta">{formatCount(pendingTxCount)} tx · {formatBytes(pendingBytes)}</span>
          </div>
          <div class="cube-row pending-row">
            {#each pendingBlocks as block}
              <a
                class="cube pending"
                href={withBase('/mempool')}
                style={pendingStyle(block)}
                title={`Pending block ${block.index + 1}: ${formatCount(block.tx_count)} tx, ${formatMb(block.bytes)}, fee rate ${formatFeeNumber(block.fee_rate)} gr/B`}
              >
                <span class="cube-height">Pending #{block.index + 1}</span>
                <span class="cube-body">
                  <span class="cube-fee">~{formatFeeNumber(block.fee_rate)}<span class="unit">gr/B</span></span>
                  <span class="cube-span">{pendingFeeSpan(block)}</span>
                  <span class="cube-size">{formatMb(block.bytes)}</span>
                  <span class="cube-tx">{formatCount(block.tx_count)} tx</span>
                  <span class="cube-time">projected</span>
                </span>
              </a>
            {/each}
          </div>
        </div>

        <div class="rail-divider" aria-hidden="true">
          <span class="divider-line"></span>
          <span class="divider-arrow">→</span>
          <span class="divider-line"></span>
        </div>

        <div class="chain-group">
          <div class="group-label">
            <span class="group-title">Confirmed</span>
            <span class="group-meta">newest → oldest · {formatCount(confirmedBlocks.length)} blocks</span>
          </div>
          <div class="cube-row mined-row">
            {#each confirmedBlocks as block, i}
              <a
                class="cube mined"
                class:newest={i === 0}
                href={withBase(`/block/${block.height}`)}
                style={minedStyle(block)}
                title={`Block ${block.height}: ${formatCount(block.tx_count)} tx, ${formatMb(block.bytes)}, fee rate ${formatFeeNumber(block.fee_rate)} gr/B, ${feeTitle(block)}`}
              >
                <span class="cube-height">#{formatCount(block.height)}</span>
                <span class="cube-body">
                  <span class="cube-fee">
                    {block.fee_rate === null || block.fee_rate === undefined
                      ? '—'
                      : `~${formatFeeNumber(block.fee_rate)}`}<span class="unit">gr/B</span>
                  </span>
                  <span class="cube-span">
                    {#if block.coinbase_only}
                      coinbase only
                    {:else if block.total_fees === null || block.total_fees === undefined}
                      fee rate
                    {:else}
                      {formatXsl(block.total_fees)} fees
                    {/if}
                  </span>
                  <span class="cube-size">{formatMb(block.bytes)}</span>
                  <span class="cube-tx">{formatCount(block.tx_count)} tx</span>
                  <span class="cube-time"><Age timestamp={block.timestamp} /></span>
                </span>
              </a>
            {/each}
          </div>
        </div>
      </div>
    </div>
    <div class="chain-fade" aria-hidden="true"></div>
  </div>

  <div class="chain-legend">
    <span class="legend-item"><span class="swatch pending-swatch"></span> Pending projected block</span>
    <span class="legend-item"><span class="swatch mined-swatch"></span> Mined block</span>
    <span class="legend-item">Fee rate</span>
    <span class="fee-ramp" aria-hidden="true"></span>
    <span class="legend-item ramp-label">low → high</span>
    <span class="legend-item scroll-hint">Scroll for older blocks →</span>
  </div>
</div>

<style>
  .chain-panel {
    background: var(--bg-2);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    overflow: hidden;
  }

  .chain-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 0.9rem 1rem 0.5rem;
  }

  .chain-eyebrow {
    font-size: 0.68rem;
    font-weight: 500;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--accent);
  }

  .chain-title h2 {
    margin-top: 0.35rem;
    font-size: clamp(1.15rem, 2vw, 1.45rem);
    font-weight: 500;
  }

  .flow {
    color: var(--accent);
    font-weight: 400;
  }

  .chain-actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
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

  .chain-sub {
    max-width: 82ch;
    padding: 0 1rem 0.75rem;
    color: var(--muted);
    font-size: 0.78rem;
    line-height: 1.55;
  }

  .chain-scroll-wrap {
    position: relative;
  }

  .chain-fade {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 48px;
    background: linear-gradient(90deg, transparent, var(--bg-2));
    pointer-events: none;
  }

  .chain-scroll {
    overflow-x: auto;
    overflow-y: hidden;
    padding: 0 0.5rem 0.75rem;
    scrollbar-color: var(--line-2) transparent;
  }

  .chain-rail {
    display: flex;
    align-items: flex-start;
    gap: 1.4rem;
    min-width: max-content;
    padding: 0.25rem 0.25rem 0.5rem;
  }

  .chain-group {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .group-label {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
    padding-left: 0.4rem;
  }

  .group-title {
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--ink-2);
  }

  .group-meta {
    font-family: var(--mono);
    font-size: 0.64rem;
    color: var(--muted);
  }

  .cube-row {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    padding: 3.1rem 0.5rem 0.5rem 1.6rem;
  }

  .cube {
    position: relative;
    display: block;
    flex: 0 0 auto;
    width: 118px;
    height: 118px;
    margin-right: 0.65rem;
    background: var(--cube-bg, #232838);
    color: #fff;
    text-decoration: none;
    transition: transform 140ms ease, filter 140ms ease;
  }

  .cube:hover {
    transform: translateY(-3px);
    filter: brightness(1.12);
    text-decoration: none;
  }

  .cube::after {
    content: '';
    position: absolute;
    width: 118px;
    height: 22.7px;
    top: -22.7px;
    left: -18.9px;
    background: var(--cube-top, #2c3448);
    transform: skew(40deg);
    transform-origin: top;
  }

  .cube::before {
    content: '';
    position: absolute;
    width: 18.9px;
    height: 118px;
    top: -11.3px;
    left: -18.9px;
    background: var(--cube-side, #191c27);
    transform: skewY(50deg);
    transform-origin: top;
  }

  .cube.pending {
    border: 1px solid rgba(255, 255, 255, 0.08);
  }

  .cube.newest::after {
    box-shadow: inset 0 0 0 1px rgba(0, 221, 255, 0.5);
  }

  .cube.newest {
    animation: newest-glow 2.4s ease-out 1;
  }

  @keyframes newest-glow {
    0% {
      box-shadow: 0 0 0 3px rgba(0, 221, 255, 0.5);
    }
    100% {
      box-shadow: 0 0 0 0 rgba(0, 221, 255, 0);
    }
  }

  .cube-height {
    position: absolute;
    top: -46px;
    left: 0;
    width: 100%;
    text-align: center;
    font-family: var(--mono);
    font-size: 0.7rem;
    font-weight: 600;
    color: var(--ink-2);
    white-space: nowrap;
  }

  .cube-body {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.1rem;
    height: 100%;
    padding: 0.4rem 0.35rem 0.3rem;
    text-align: center;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
  }

  .cube-fee {
    font-family: var(--mono);
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1.15;
  }

  .cube-fee .unit {
    margin-left: 0.15rem;
    font-size: 0.52rem;
    font-weight: 400;
    opacity: 0.8;
  }

  .cube-span {
    font-family: var(--mono);
    font-size: 0.54rem;
    line-height: 1.15;
    opacity: 0.85;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cube-size {
    margin-top: 0.35rem;
    font-family: var(--mono);
    font-size: 0.72rem;
    font-weight: 700;
    line-height: 1.15;
    white-space: nowrap;
  }

  .cube-tx {
    font-size: 0.56rem;
    line-height: 1.2;
    opacity: 0.9;
  }

  .cube-time {
    margin-top: 0.15rem;
    font-family: var(--mono);
    font-size: 0.56rem;
    line-height: 1.2;
    opacity: 0.85;
    white-space: nowrap;
  }

  .cube-time :global(.age) {
    font-size: 0.56rem;
  }

  .rail-divider {
    display: flex;
    flex-direction: column;
    align-items: center;
    align-self: stretch;
    width: 2rem;
    margin-top: 2.4rem;
    gap: 0.35rem;
  }

  .divider-line {
    flex: 1;
    width: 1px;
    background: linear-gradient(180deg, transparent, var(--line-2), transparent);
  }

  .divider-arrow {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border: 1px solid var(--line-2);
    border-radius: 50%;
    background: var(--panel);
    color: var(--accent);
    font-size: 0.9rem;
  }

  .chain-legend {
    display: flex;
    align-items: center;
    gap: 0.85rem;
    flex-wrap: wrap;
    padding: 0.6rem 1rem 0.7rem;
    border-top: 1px solid var(--line);
    font-size: 0.66rem;
    color: var(--muted);
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .swatch {
    width: 9px;
    height: 9px;
    border-radius: 1px;
  }

  .pending-swatch {
    background: #403834;
    border: 1px solid #554b45;
  }

  .mined-swatch {
    background: linear-gradient(135deg, #232838, #2c3448);
  }

  .fee-ramp {
    width: 90px;
    height: 8px;
    border-radius: 1px;
    background: linear-gradient(90deg, #007d3d, #7d7d06, #bf7d12, #bb4339, #ae005b);
  }

  .ramp-label {
    margin-left: -0.4rem;
  }

  .scroll-hint {
    margin-left: auto;
  }

  @media (max-width: 760px) {
    .chain-head {
      align-items: flex-start;
    }

    .chain-actions {
      width: 100%;
    }

    .cube {
      width: 104px;
      height: 104px;
    }

    .cube::after {
      width: 104px;
      height: 20px;
      top: -20px;
      left: -16.6px;
    }

    .cube::before {
      width: 16.6px;
      height: 104px;
      top: -10px;
      left: -16.6px;
    }

    .cube-row {
      padding-top: 2.8rem;
    }

    .cube-height {
      top: -40px;
    }

    .cube-size {
      font-size: 0.66rem;
    }

    .scroll-hint {
      display: none;
    }
  }
</style>
