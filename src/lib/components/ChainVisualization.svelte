<script>
  import Age from './Age.svelte';
  import {
    feeColor,
    formatBytes,
    formatCount,
    formatFeeNumber,
    formatMb,
    formatXsl,
    MAX_BLOCK_BYTES,
    shadeHex
  } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let {
    chain = null,
    info = null,
    onRefresh = null,
    refreshing = false,
    selectedHeight = null,
    compact = false,
    liveStatus = 'live'
  } = $props();

  let pendingBlocks = $derived(chain?.pendingBlocks ?? []);
  // Mempool.space orders pending blocks right-to-left away from the center divider
  // so Pending #1 (next block to be mined) sits immediately left of the divider.
  let orderedPending = $derived([...pendingBlocks].reverse());
  let confirmedBlocks = $derived(chain?.confirmedBlocks ?? []);
  let historical = $derived(Boolean(chain?.historical));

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

  function fillPct(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return 0;
    return Math.min(100, Math.max(4, (n / MAX_BLOCK_BYTES) * 100));
  }

  function cubeSizeLabel(bytes) {
    const n = Number(bytes) || 0;
    if (n >= 10_000) return formatMb(n);
    return formatBytes(n);
  }

  function minedStyle(block) {
    const rate = Number(block?.median_fee_rate ?? block?.fee_rate) || 0;
    const fill = fillPct(block?.bytes);
    if (rate > 1.5) {
      const base = feeColor(rate);
      const bottom = shadeHex(base, 0.78);
      const top = shadeHex(base, 1.24);
      const side = shadeHex(base, 0.62);
      return `--cube-bg: linear-gradient(180deg, ${base} 0%, ${bottom} 100%); --cube-top: ${top}; --cube-side: ${side}; --fill-pct: ${fill}%;`;
    }
    // Signature mempool.space purple-indigo gradient for mined blocks
    return `--cube-bg: linear-gradient(180deg, #622eb5 0%, #3148b8 100%); --cube-top: #7e49d4; --cube-side: #2a2468; --fill-pct: ${fill}%;`;
  }

  function pendingStyle(block) {
    const txs = Array.isArray(block?.txs) ? block.txs : [];
    const fill = fillPct(block?.bytes);
    if (txs.length === 0) {
      return `--cube-bg: linear-gradient(180deg, #4b473b 0%, #34332d 100%); --cube-top: #635e4e; --cube-side: #2b2923; --fill-pct: 0%;`;
    }
    const rates = txs
      .map((tx) => Number(tx.fee_per_byte) || 0)
      .sort((a, b) => a - b);
    const min = rates[0] ?? 1;
    const max = rates[rates.length - 1] ?? min;
    const startColor = feeColor(min);
    const endColor = feeColor(max);
    return `--cube-bg: linear-gradient(135deg, ${startColor} 0%, ${endColor} 100%); --cube-top: ${shadeHex(endColor, 1.22)}; --cube-side: ${shadeHex(startColor, 0.65)}; --fill-pct: ${fill}%;`;
  }

  function pendingFeeSpan(block) {
    const txs = Array.isArray(block?.txs) ? block.txs : [];
    if (txs.length === 0) return 'mempool empty';
    const rates = txs.map((tx) => Number(tx.fee_per_byte) || 0);
    const min = Math.min(...rates);
    const max = Math.max(...rates);
    if (min === max) return `${formatFeeNumber(max)} gr/B`;
    return `${formatFeeNumber(min)} – ${formatFeeNumber(max)} gr/B`;
  }

  function minedFeeSpan(block) {
    if (block?.coinbase_only) return 'coinbase only';
    if (
      block?.min_fee_rate !== null &&
      block?.min_fee_rate !== undefined &&
      block?.max_fee_rate !== null &&
      block?.max_fee_rate !== undefined
    ) {
      if (block.min_fee_rate === block.max_fee_rate) {
        return `${formatFeeNumber(block.max_fee_rate)} gr/B`;
      }
      return `${formatFeeNumber(block.min_fee_rate)} – ${formatFeeNumber(block.max_fee_rate)} gr/B`;
    }
    if (block?.total_fees !== null && block?.total_fees !== undefined) {
      return `${formatXsl(block.total_fees)} fees`;
    }
    return 'confirmed';
  }

  function minedPrimaryFee(block) {
    const val = block?.median_fee_rate ?? block?.fee_rate;
    if (val === null || val === undefined) return null;
    return val;
  }

  function feeTitle(block) {
    if (block?.total_fees === null || block?.total_fees === undefined) {
      return 'Fee data unavailable';
    }
    return `${formatXsl(block.total_fees)} in fees`;
  }
</script>

<div class="chain-panel" class:compact>
  {#if !compact}
    <div class="chain-head">
      <div class="chain-title">
        <div class="chain-eyebrow">Live chain</div>
        <div class="chain-counts">
          <span class="pill-tag pending-tag">Pending · {formatCount(pendingTxCount)} tx</span>
          <span class="pill-tag confirmed-tag">Confirmed · {formatCount(confirmedBlocks.length)} blocks</span>
        </div>
      </div>
      <div class="chain-actions">
        <span class="net-badge {networkClass}">{network}</span>
        <span class="pill">
          <span
            class="live-dot"
            class:offline={!info || liveStatus === 'offline'}
            class:reconnecting={liveStatus === 'reconnecting'}
          ></span>
          {!info || liveStatus === 'offline' ? 'offline' : liveStatus === 'reconnecting' ? 'syncing' : 'live'}
        </span>
        <a class="btn sm ghost" href={withBase('/mempool')}>Mempool</a>
        {#if onRefresh}
          <button class="btn sm" type="button" onclick={onRefresh} disabled={refreshing}>
            {refreshing ? 'Syncing…' : 'Refresh'}
          </button>
        {/if}
      </div>
    </div>
  {/if}

  <div class="chain-scroll-wrap">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="chain-scroll" role="region" aria-label="Live chain visualization" tabindex="0">
      <div class="chain-rail" class:historical>
        {#if !historical && orderedPending.length > 0}
          <div class="chain-group pending-group">
            <div class="cube-row pending-row">
              {#each orderedPending as block (block.index)}
                <a
                  class="cube pending"
                  class:empty-pending={block.empty}
                  href={withBase('/mempool')}
                  style={pendingStyle(block)}
                  title={`Next block #${block.index + 1}: ${formatCount(block.tx_count)} tx, ${formatMb(block.bytes)}, fee rate ${formatFeeNumber(block.fee_rate)} gr/B`}
                >
                  <span class="cube-height pending-label">
                    {block.index === 0 ? 'Next block' : `Pending +${block.index + 1}`}
                  </span>
                  <span class="cube-fill" aria-hidden="true"></span>
                  <span class="cube-body">
                    <span class="cube-fee">
                      ~{formatFeeNumber(block.fee_rate)}<span class="unit">gr/B</span>
                    </span>
                    <span class="cube-span">{pendingFeeSpan(block)}</span>
                    <span class="cube-size">{cubeSizeLabel(block.bytes)}</span>
                    <span class="cube-tx">
                      {formatCount(block.tx_count)} transaction{block.tx_count === 1 ? '' : 's'}
                    </span>
                    <span class="cube-time">
                      {block.empty ? 'waiting for txs' : 'in ~5 minutes'}
                    </span>
                  </span>
                </a>
              {/each}
            </div>
          </div>

          <div class="rail-divider" aria-hidden="true" title="Mempool | Confirmed blocks">
            <span class="dashed-line"></span>
          </div>
        {/if}

        <div class="chain-group confirmed-group">
          <div class="cube-row mined-row">
            {#each confirmedBlocks as block, i (block.height)}
              {@const primaryFee = minedPrimaryFee(block)}
              {@const isSelected = selectedHeight !== null && Number(block.height) === Number(selectedHeight)}
              <a
                class="cube mined"
                class:newest={!historical && i === 0}
                class:selected={isSelected}
                href={withBase(`/block/${block.height}`)}
                style={minedStyle(block)}
                aria-current={isSelected ? 'page' : undefined}
                title={`Block #${block.height}: ${formatCount(block.tx_count)} tx, ${formatMb(block.bytes)}, ${feeTitle(block)}`}
              >
                <span class="cube-height">#{formatCount(block.height)}</span>
                <span class="cube-fill" aria-hidden="true"></span>
                <span class="cube-body">
                  <span class="cube-fee">
                    {#if primaryFee === null}
                      —
                    {:else}
                      ~{formatFeeNumber(primaryFee)}<span class="unit">gr/B</span>
                    {/if}
                  </span>
                  <span class="cube-span">{minedFeeSpan(block)}</span>
                  <span class="cube-size">{cubeSizeLabel(block.bytes)}</span>
                  <span class="cube-tx">
                    {formatCount(block.tx_count)} transaction{block.tx_count === 1 ? '' : 's'}
                  </span>
                  <span class="cube-time"><Age timestamp={block.timestamp} /></span>
                </span>
                {#if isSelected}
                  <span class="selected-pointer" aria-hidden="true"></span>
                {/if}
              </a>
            {/each}
          </div>
        </div>
      </div>
    </div>
    <div class="chain-fade" aria-hidden="true"></div>
  </div>

  {#if !compact}
    <div class="chain-legend">
      <span class="legend-item">
        <span class="swatch pending-swatch"></span> Pending ({formatBytes(pendingBytes)})
      </span>
      <span class="legend-item">
        <span class="swatch mined-swatch"></span> Confirmed (newest → oldest)
      </span>
      <span class="legend-item">Fee rate</span>
      <span class="fee-ramp" aria-hidden="true"></span>
      <span class="legend-item ramp-label">low → high</span>
      <span class="legend-item scroll-hint">Click any block to inspect →</span>
    </div>
  {/if}
</div>

<style>
  .chain-panel {
    background: var(--bg-2);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    overflow: hidden;
  }

  .chain-panel.compact {
    background: rgba(22, 24, 41, 0.85);
    border-color: rgba(255, 255, 255, 0.06);
  }

  .chain-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 0.7rem 1rem 0.25rem;
  }

  .chain-title {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .chain-eyebrow {
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--accent);
  }

  .chain-counts {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .pill-tag {
    font-family: var(--mono);
    font-size: 0.65rem;
    padding: 0.12rem 0.45rem;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.05);
    color: var(--muted);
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

  .chain-scroll-wrap {
    position: relative;
  }

  .chain-fade {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 44px;
    background: linear-gradient(90deg, transparent, var(--bg-2));
    pointer-events: none;
  }

  .chain-scroll {
    overflow-x: auto;
    overflow-y: hidden;
    padding: 0 0.6rem 0.6rem;
    scrollbar-color: var(--line-2) transparent;
  }

  .chain-panel.compact .chain-scroll {
    padding-bottom: 0.9rem;
  }

  .chain-rail {
    display: flex;
    align-items: stretch;
    gap: 1.25rem;
    min-width: max-content;
    padding: 0.15rem 0.5rem 0.5rem;
  }

  .chain-rail.historical {
    justify-content: center;
  }

  .chain-group {
    display: flex;
    flex-direction: column;
    justify-content: center;
  }

  .cube-row {
    display: flex;
    align-items: flex-start;
    gap: 0.85rem;
    padding: 3.15rem 0.4rem 0.55rem 1.55rem;
  }

  .chain-panel.compact .cube-row {
    padding-top: 2.85rem;
    padding-bottom: 0.65rem;
  }

  .cube {
    position: relative;
    display: block;
    flex: 0 0 auto;
    width: 122px;
    height: 122px;
    margin-right: 0.6rem;
    background: var(--cube-bg, #3a4bc0);
    color: #fff;
    text-decoration: none;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.35);
    transition: transform 150ms ease, filter 150ms ease, box-shadow 150ms ease;
  }

  .chain-panel.compact .cube {
    width: 110px;
    height: 110px;
  }

  .cube:hover {
    transform: translateY(-4px);
    filter: brightness(1.13);
    text-decoration: none;
  }

  .cube::after {
    content: '';
    position: absolute;
    width: 100%;
    height: 21px;
    top: -21px;
    left: -17.5px;
    background: var(--cube-top, #7e49d4);
    transform: skew(40deg);
    transform-origin: top;
  }

  .cube::before {
    content: '';
    position: absolute;
    width: 17.5px;
    height: 100%;
    top: -10.5px;
    left: -17.5px;
    background: var(--cube-side, #2a2468);
    transform: skewY(50deg);
    transform-origin: top;
  }

  .cube-fill {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: var(--fill-pct, 0%);
    background: rgba(255, 255, 255, 0.08);
    border-top: 1px solid rgba(255, 255, 255, 0.16);
    pointer-events: none;
    transition: height 300ms ease;
  }

  .cube.pending.empty-pending {
    border: 1px dashed rgba(255, 255, 255, 0.15);
  }

  .cube.newest {
    animation: newest-block-in 650ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  .cube.selected {
    box-shadow: 0 0 0 2px var(--accent), 0 8px 24px rgba(0, 221, 255, 0.25);
    transform: translateY(-2px);
  }

  .cube.selected::after {
    box-shadow: inset 0 0 0 1px rgba(0, 221, 255, 0.7);
  }

  .selected-pointer {
    position: absolute;
    left: 50%;
    bottom: -15px;
    transform: translateX(-50%);
    width: 0;
    height: 0;
    border-left: 7px solid transparent;
    border-right: 7px solid transparent;
    border-bottom: 8px solid var(--accent);
  }

  @keyframes newest-block-in {
    0% {
      opacity: 0.4;
      transform: translateX(-18px) scale(0.95);
      box-shadow: 0 0 0 4px rgba(0, 221, 255, 0.55);
    }
    100% {
      opacity: 1;
      transform: translateX(0) scale(1);
      box-shadow: 0 6px 16px rgba(0, 0, 0, 0.35);
    }
  }

  .cube-height {
    position: absolute;
    top: -45px;
    left: -8px;
    width: calc(100% + 8px);
    text-align: center;
    font-family: var(--mono);
    font-size: 0.76rem;
    font-weight: 600;
    color: var(--accent);
    white-space: nowrap;
  }

  .cube-height.pending-label {
    color: var(--yellow);
    font-size: 0.7rem;
    font-weight: 500;
  }

  .cube-body {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    height: 100%;
    padding: 0.45rem 0.38rem 0.38rem;
    text-align: center;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
  }

  .cube-fee {
    font-family: var(--mono);
    font-size: 0.78rem;
    font-weight: 700;
    line-height: 1.15;
    color: #fff;
  }

  .cube-fee .unit {
    margin-left: 0.15rem;
    font-size: 0.56rem;
    font-weight: 400;
    opacity: 0.85;
  }

  .cube-span {
    font-family: var(--mono);
    font-size: 0.58rem;
    line-height: 1.15;
    color: #ffe266;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cube-size {
    margin-top: 0.18rem;
    font-family: var(--mono);
    font-size: 0.82rem;
    font-weight: 700;
    line-height: 1.15;
    color: #fff;
    white-space: nowrap;
  }

  .cube-tx {
    font-size: 0.6rem;
    line-height: 1.2;
    color: rgba(255, 255, 255, 0.9);
    white-space: nowrap;
  }

  .cube-time {
    font-family: var(--mono);
    font-size: 0.58rem;
    line-height: 1.2;
    color: rgba(255, 255, 255, 0.82);
    white-space: nowrap;
  }

  .cube-time :global(.age) {
    font-size: 0.58rem;
  }

  .rail-divider {
    display: flex;
    align-items: stretch;
    justify-content: center;
    padding: 1.4rem 0.25rem 0.4rem;
  }

  .dashed-line {
    width: 0;
    border-left: 2px dashed rgba(255, 255, 255, 0.32);
  }

  .chain-legend {
    display: flex;
    align-items: center;
    gap: 0.85rem;
    flex-wrap: wrap;
    padding: 0.52rem 1rem 0.6rem;
    border-top: 1px solid var(--line);
    font-size: 0.68rem;
    color: var(--muted);
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .swatch {
    width: 10px;
    height: 10px;
    border-radius: 2px;
  }

  .pending-swatch {
    background: linear-gradient(135deg, #557d00, #bf7d12);
  }

  .mined-swatch {
    background: linear-gradient(180deg, #622eb5, #3148b8);
  }

  .fee-ramp {
    width: 88px;
    height: 8px;
    border-radius: 2px;
    background: linear-gradient(90deg, #007d3d, #7d7d06, #bf7d12, #bb4339, #ae005b);
  }

  .ramp-label {
    margin-left: -0.4rem;
  }

  .scroll-hint {
    margin-left: auto;
  }

  @media (max-width: 760px) {
    .cube {
      width: 104px;
      height: 104px;
    }

    .chain-panel.compact .cube {
      width: 96px;
      height: 96px;
    }

    .cube::after {
      height: 18px;
      top: -18px;
      left: -15px;
    }

    .cube::before {
      width: 15px;
      top: -9px;
      left: -15px;
    }

    .cube-row {
      padding-top: 2.8rem;
    }

    .cube-height {
      top: -39px;
      font-size: 0.68rem;
    }

    .cube-size {
      font-size: 0.72rem;
    }

    .scroll-hint {
      display: none;
    }
  }
</style>
