<script>
  import { countryFlag } from '$lib/analytics.js';
  import { formatCount } from '$lib/format.js';

  let { clusters = [], privateCount = 0 } = $props();

  // Equirectangular projection into 1000 x 500 viewBox:
  // x = ((lon + 180) / 360) * 1000, y = ((90 - lat) / 180) * 500
  function project(lon, lat) {
    const x = ((Number(lon) + 180) / 360) * 1000;
    const y = ((90 - Number(lat)) / 180) * 500;
    return { x, y };
  }

  function poly(coords) {
    return coords
      .map(([lon, lat], i) => {
        const { x, y } = project(lon, lat);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ') + ' Z';
  }

  // Clean, self-contained simplified world landmass polygons (longitude, latitude).
  const CONTINENTS = [
    // North & Central America
    [
      [-166, 65], [-162, 70], [-141, 70], [-125, 70], [-110, 68], [-94, 68], [-82, 62],
      [-78, 53], [-64, 60], [-55, 52], [-60, 45], [-67, 45], [-70, 42], [-75, 36],
      [-81, 25], [-83, 30], [-90, 29], [-97, 26], [-96, 19], [-88, 21], [-83, 15],
      [-78, 9], [-83, 9], [-92, 14], [-105, 20], [-110, 24], [-117, 32], [-124, 40],
      [-125, 49], [-136, 58], [-152, 60], [-162, 56], [-166, 60]
    ],
    // Greenland
    [
      [-52, 60], [-42, 60], [-32, 68], [-18, 76], [-24, 82], [-50, 82], [-68, 76], [-56, 68]
    ],
    // Cuba / Caribbean hint
    [[-85, 22], [-75, 20], [-76, 22], [-84, 23]],
    // South America
    [
      [-78, 9], [-72, 11], [-62, 10], [-50, 1], [-35, -6], [-38, -14], [-42, -23],
      [-52, -33], [-62, -40], [-68, -54], [-74, -52], [-72, -37], [-71, -18],
      [-81, -5], [-80, 2]
    ],
    // Europe (Mainland)
    [
      [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [10, 57], [14, 54],
      [21, 55], [28, 60], [38, 65], [58, 69], [60, 55], [48, 46], [38, 45], [29, 41],
      [24, 37], [18, 40], [16, 44], [13, 45], [8, 44], [3, 42], [-5, 36]
    ],
    // Scandinavia
    [
      [5, 59], [11, 58], [18, 60], [22, 66], [30, 70], [20, 70], [12, 66], [5, 62]
    ],
    // UK & Ireland
    [[-6, 50], [1, 51], [0, 55], [-4, 58], [-6, 56], [-5, 52]],
    [[-10, 52], [-6, 52], [-6, 55], [-10, 54]],
    // Iceland
    [[-24, 64], [-14, 64], [-15, 66], [-23, 66]],
    // Africa
    [
      [-17, 15], [-13, 28], [-6, 36], [10, 37], [15, 32], [25, 32], [33, 31],
      [43, 12], [51, 11], [41, -2], [40, -15], [33, -26], [28, -33], [18, -34],
      [14, -22], [12, -6], [9, 4], [-7, 5], [-16, 11]
    ],
    // Madagascar
    [[44, -25], [47, -25], [50, -14], [47, -15]],
    // Asia
    [
      [28, 41], [36, 37], [35, 31], [44, 13], [59, 22], [50, 30], [66, 25], [73, 19],
      [77, 8], [82, 16], [89, 22], [97, 16], [101, 4], [104, 2], [104, 12], [109, 12],
      [108, 21], [120, 24], [122, 31], [119, 39], [127, 35], [130, 42], [140, 52],
      [142, 60], [160, 60], [174, 65], [160, 71], [125, 73], [100, 76], [74, 72],
      [60, 69], [58, 55], [48, 46], [40, 42]
    ],
    // Japan
    [[130, 32], [136, 34], [141, 36], [145, 44], [140, 43], [136, 37], [130, 34]],
    // Taiwan & Philippines
    [[120, 22], [122, 25], [121, 25], [120, 23]],
    [[120, 14], [123, 18], [126, 8], [122, 7]],
    // Indonesia (Sumatra, Java, Borneo, Sulawesi)
    [[96, 5], [105, -6], [103, -6], [95, 3]],
    [[106, -6], [115, -8], [114, -9], [106, -7]],
    [[109, 1], [117, 6], [118, -3], [111, -3]],
    // Papua New Guinea
    [[132, -2], [142, -4], [150, -10], [144, -9], [135, -5]],
    // Australia
    [
      [114, -22], [122, -17], [131, -12], [137, -16], [143, -11], [153, -27],
      [150, -37], [140, -38], [131, -32], [115, -34], [113, -26]
    ],
    // New Zealand
    [[167, -46], [174, -41], [178, -37], [173, -35], [171, -42], [166, -45]]
  ].map(poly);

  let selectedId = $state(null);

  let plotted = $derived(
    clusters.map((c) => {
      const { x, y } = project(c.lon, c.lat);
      const r = Math.min(13, 5 + Math.sqrt(Math.max(1, c.count)) * 2.1);
      return { ...c, x, y, r };
    })
  );

  let activeCluster = $derived(
    selectedId ? plotted.find((c) => c.id === selectedId) ?? null : null
  );
</script>

<div class="map-shell">
  <svg
    class="world-svg"
    viewBox="0 0 1000 500"
    role="img"
    aria-label="Geographic distribution of discovered Scruple nodes"
  >
    <!-- Graticule grid -->
    {#each [-60, -30, 0, 30, 60] as lat}
      {@const y = ((90 - lat) / 180) * 500}
      <line
        x1="0"
        y1={y}
        x2="1000"
        y2={y}
        class={lat === 0 ? 'graticule equator' : 'graticule'}
      />
    {/each}
    {#each [-120, -60, 0, 60, 120] as lon}
      {@const x = ((lon + 180) / 360) * 1000}
      <line x1={x} y1="0" x2={x} y2="500" class="graticule" />
    {/each}

    <!-- Landmasses -->
    <g class="land">
      {#each CONTINENTS as d}
        <path {d} />
      {/each}
    </g>

    <!-- Node clusters -->
    {#each plotted as c (c.id)}
      {@const isActive = selectedId === c.id}
      {@const isReachable = c.reachableCount > 0}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <g
        class="marker"
        class:selected={isActive}
        transform={`translate(${c.x.toFixed(1)}, ${c.y.toFixed(1)})`}
        onpointerenter={() => (selectedId = c.id)}
        onclick={() => (selectedId = isActive ? null : c.id)}
      >
        {#if isReachable}
          <circle class="pulse" r={c.r + 7} fill="none" stroke="var(--accent)" />
        {/if}
        <circle
          class="halo"
          r={c.r + 5}
          fill={isReachable ? 'var(--accent)' : 'var(--muted)'}
        />
        <circle
          class="core"
          r={c.r}
          fill={isReachable ? 'var(--accent)' : 'var(--dim)'}
          stroke="var(--bg)"
          stroke-width="1.6"
        />
        {#if c.count > 1}
          <text class="cluster-count" y="3.5" text-anchor="middle">{c.count}</text>
        {/if}
        <title>
          {c.city ? `${c.city}, ` : ''}{c.country} ({c.reachableCount}/{c.count} reachable)
        </title>
      </g>
    {/each}
  </svg>

  <div class="map-bar">
    <div class="map-legend">
      <span><i class="dot cyan"></i> Reachable node cluster</span>
      <span><i class="dot gray"></i> Known / unreachable</span>
      {#if privateCount > 0}
        <span class="muted">· {formatCount(privateCount)} private/LAN peer{privateCount === 1 ? '' : 's'} omitted from map</span>
      {/if}
    </div>
    {#if plotted.length > 0}
      <span class="mono tiny muted">Hover or click a marker to inspect</span>
    {/if}
  </div>

  {#if activeCluster}
    <div class="cluster-card">
      <div class="cluster-head">
        <div>
          <span class="flag">{countryFlag(activeCluster.countryCode)}</span>
          <strong>
            {activeCluster.city ? `${activeCluster.city}, ` : ''}{activeCluster.region && activeCluster.region !== activeCluster.city ? `${activeCluster.region}, ` : ''}{activeCluster.country}
          </strong>
        </div>
        <div class="inline">
          <span class="badge green">{activeCluster.reachableCount} reachable</span>
          {#if activeCluster.count > activeCluster.reachableCount}
            <span class="badge dim">{activeCluster.count} total</span>
          {/if}
          <button
            type="button"
            class="close-btn"
            aria-label="Close location details"
            onclick={() => (selectedId = null)}
          >×</button>
        </div>
      </div>
      <div class="cluster-list">
        {#each activeCluster.nodes.slice(0, 8) as n}
          <div class="cluster-node mono">
            <span class="node-addr">
              <span class="status-dot" class:ok={n.reachable}></span>
              {n.addr}
            </span>
            <span class="muted">{n.org || '—'}</span>
            <span>{n.height !== null ? `#${formatCount(n.height)}` : '—'}</span>
            <span>{n.rttMs !== null ? `${n.rttMs} ms` : '—'}</span>
          </div>
        {/each}
        {#if activeCluster.nodes.length > 8}
          <p class="tiny muted">+ {activeCluster.nodes.length - 8} more nodes in this location</p>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .map-shell {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .world-svg {
    width: 100%;
    height: auto;
    border-radius: 3px;
    background: radial-gradient(ellipse at 50% 45%, #121827 0%, #0b0e16 100%);
    border: 1px solid var(--line);
  }

  .graticule {
    stroke: rgba(255, 255, 255, 0.045);
    stroke-width: 0.8;
  }

  .graticule.equator {
    stroke: rgba(255, 255, 255, 0.08);
    stroke-dasharray: 4 4;
  }

  .land path {
    fill: #1f273a;
    stroke: #323c55;
    stroke-width: 0.9;
    stroke-linejoin: round;
  }

  .marker {
    cursor: pointer;
  }

  .marker .halo {
    opacity: 0.22;
    transition: opacity 140ms ease;
  }

  .marker:hover .halo,
  .marker.selected .halo {
    opacity: 0.45;
  }

  .marker .pulse {
    stroke-width: 1.3;
    opacity: 0.4;
    animation: map-pulse 2.8s ease-out infinite;
  }

  @keyframes map-pulse {
    0% {
      opacity: 0.55;
      transform: scale(0.75);
    }
    100% {
      opacity: 0;
      transform: scale(1.65);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .marker .pulse {
      animation: none;
    }
  }

  .cluster-count {
    fill: #071018;
    font-family: var(--mono);
    font-size: 9.5px;
    font-weight: 700;
    pointer-events: none;
  }

  .map-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
    font-size: 0.7rem;
    color: var(--ink-2);
  }

  .map-legend {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.85rem;
  }

  .map-legend span {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .dot.cyan {
    background: var(--accent);
    box-shadow: 0 0 6px rgba(0, 221, 255, 0.6);
  }

  .dot.gray {
    background: var(--dim);
  }

  .cluster-card {
    padding: 0.75rem 0.9rem;
    background: var(--panel-2);
    border: 1px solid var(--line-2);
    border-radius: 4px;
  }

  .cluster-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding-bottom: 0.55rem;
    margin-bottom: 0.55rem;
    border-bottom: 1px solid var(--line);
    font-size: 0.82rem;
  }

  .flag {
    margin-right: 0.35rem;
  }

  .close-btn {
    width: 24px;
    height: 24px;
    border: 1px solid var(--line-2);
    border-radius: 3px;
    background: transparent;
    color: var(--muted);
    line-height: 1;
  }

  .close-btn:hover {
    color: var(--ink);
    border-color: var(--muted);
  }

  .cluster-list {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .cluster-node {
    display: grid;
    grid-template-columns: minmax(140px, 1.2fr) minmax(100px, 1.2fr) 72px 64px;
    gap: 0.6rem;
    align-items: center;
    font-size: 0.7rem;
    padding: 0.25rem 0;
    border-bottom: 1px solid rgba(38, 44, 61, 0.55);
  }

  .cluster-node:last-child {
    border-bottom: 0;
  }

  .node-addr {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--ink);
  }

  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--dim);
    flex-shrink: 0;
  }

  .status-dot.ok {
    background: var(--green-badge);
  }

  @media (max-width: 680px) {
    .cluster-node {
      grid-template-columns: 1fr auto;
    }
    .cluster-node > :nth-child(2),
    .cluster-node > :nth-child(3) {
      display: none;
    }
  }
</style>
