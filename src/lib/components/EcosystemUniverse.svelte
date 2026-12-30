<script>
  import { browser } from '$app/environment';
  import { onDestroy, onMount } from 'svelte';
  import {
    computeGrowthState,
    LIVE_TIMELINE_PROGRESS,
    WALLET_RAILS
  } from '$lib/ecosystem/catalog.js';
  import { countryFlag } from '$lib/analytics.js';
  import { formatCount, formatHashrate, formatXsl } from '$lib/format.js';
  import { live } from '$lib/live.svelte.js';
  import { withBase } from '$lib/paths.js';

  let { data, onInspectRequest = null } = $props();

  let viewportEl = $state();
  let stageEl = $state();
  let engine = null;
  let webglError = $state(null);

  let timelineProgress = $state(LIVE_TIMELINE_PROGRESS);
  let playing = $state(false);
  let playRaf = null;
  let lastPlayTs = 0;

  let activePreset = $state('overview');
  let selectedEntity = $state(null);
  let hoveredId = $state(null);
  let projectedLabels = $state.raw([]);
  let isFullscreen = $state(false);
  let legendOpen = $state(true);
  let autoRotate = $state(true);

  let layers = $state({
    nodes: true,
    ecash: true,
    sidechains: true,
    wallets: true,
    mining: true,
    gaming: true,
    apps: true,
    hardware: true,
    labels: true
  });

  let growth = $derived(computeGrowthState(data, timelineProgress));

  // React to live SSE block arrivals by pulsing the 3D Blockchain sphere!
  let lastBlockSeq = 0;
  $effect(() => {
    const seq = live.blockSeq;
    if (seq > lastBlockSeq && lastBlockSeq > 0) {
      engine?.triggerBlockMined();
    }
    lastBlockSeq = seq;
  });

  $effect(() => {
    if (engine && data) {
      engine.updateLiveData(data);
    }
  });

  export function focusAndSelect(entityId) {
    if (!engine || !entityId) return;
    engine.setSelected(entityId);
    engine.focusEntity(entityId);
    const found = engine.entityRegistry.get(entityId) ?? null;
    selectedEntity = found;
    stageEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function selectPreset(key) {
    activePreset = key;
    engine?.focusPreset(key);
  }

  function toggleLayer(key) {
    layers[key] = !layers[key];
    engine?.setVisibility(key, layers[key]);
  }

  function toggleAutoRotate() {
    autoRotate = !autoRotate;
    engine?.setAutoRotate(autoRotate);
  }

  function onScrub(ev) {
    stopPlayback();
    const val = Number(ev.currentTarget.value);
    timelineProgress = val;
    engine?.setTimelineProgress(val);
  }

  function jumpToProgress(val) {
    stopPlayback();
    timelineProgress = val;
    engine?.setTimelineProgress(val);
  }

  function stopPlayback() {
    playing = false;
    if (playRaf !== null) {
      cancelAnimationFrame(playRaf);
      playRaf = null;
    }
  }

  function togglePlayback() {
    if (playing) {
      stopPlayback();
      return;
    }
    if (timelineProgress >= 0.99) {
      timelineProgress = 0.0;
      engine?.setTimelineProgress(0.0);
    }
    playing = true;
    lastPlayTs = performance.now();
    const step = (now) => {
      if (!playing) return;
      const dt = Math.min(0.1, (now - lastPlayTs) / 1000);
      lastPlayTs = now;
      const next = timelineProgress + dt * 0.055; // ~18s full Genesis -> Future journey
      if (next >= 1) {
        timelineProgress = 1;
        engine?.setTimelineProgress(1);
        stopPlayback();
        return;
      }
      timelineProgress = next;
      engine?.setTimelineProgress(next);
      playRaf = requestAnimationFrame(step);
    };
    playRaf = requestAnimationFrame(step);
  }

  function toggleFullscreen() {
    if (!browser || !stageEl) return;
    if (!document.fullscreenElement) {
      stageEl.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  function closeInspector() {
    selectedEntity = null;
    engine?.setSelected(null);
  }

  function handleLabelClick(id) {
    if (!engine) return;
    engine.setSelected(id);
    engine.focusEntity(id);
    selectedEntity = engine.entityRegistry.get(id) ?? null;
  }

  function triggerBlock() {
    engine?.triggerBlockMined();
  }

  function triggerEcash() {
    engine?.triggerEcashPulse();
  }

  function triggerZkProof() {
    engine?.triggerZkProofPulse();
  }

  onMount(async () => {
    if (!browser || !viewportEl) return;

    const onFsChange = () => {
      isFullscreen = Boolean(document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', onFsChange);

    try {
      const { EcosystemSceneEngine } = await import('$lib/ecosystem/sceneEngine.js');
      engine = new EcosystemSceneEngine(viewportEl, data, {
        onSelect: (entity) => {
          selectedEntity = entity ?? null;
          if (entity) {
            onInspectRequest?.(entity.id);
          }
        },
        onHover: (entity) => {
          hoveredId = entity?.id ?? null;
        },
        onLabelsFrame: (labels) => {
          projectedLabels = labels;
        }
      });
    } catch (err) {
      webglError = err?.message || 'WebGL 3D context could not be initialized on this browser.';
    }

    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  });

  onDestroy(() => {
    stopPlayback();
    engine?.dispose();
    engine = null;
  });

  let sourceLabel = $derived(
    data?.source === 'local-mainnet'
      ? 'Local Mainnet RPC'
      : data?.source === 'public-mainnet'
        ? 'Live Mainnet Telemetry'
        : data?.source?.startsWith('local-')
          ? `Local ${data.network} + Mainnet L2/Pools`
          : 'Curated Snapshot'
  );
</script>

<div class="universe-stage" class:is-fullscreen={isFullscreen} bind:this={stageEl}>
  <div class="canvas-mount" bind:this={viewportEl} aria-label="Interactive 3D Scruple Ecosystem visualization"></div>

  {#if webglError}
    <div class="webgl-fallback">
      <div class="fallback-card">
        <h3>3D WebGL Renderer Unavailable</h3>
        <p>{webglError}</p>
        <p class="muted small">Scroll below to explore the live wallets, 5-guardian eCash mint, gaming rooms, ESP32 devices, and mining pools directory.</p>
      </div>
    </div>
  {/if}

  <!-- Floating Crisp 2D-Projected 3D Entity Labels -->
  {#if layers.labels && projectedLabels.length > 0}
    <div class="labels-layer" aria-hidden="false">
      {#each projectedLabels as lbl (lbl.id)}
        <button
          type="button"
          class="label-chip kind-{lbl.kind}"
          class:is-active={lbl.active || hoveredId === lbl.id}
          class:is-primary={lbl.priority === 0}
          style="transform: translate3d({lbl.x.toFixed(1)}px, {lbl.y.toFixed(1)}px, 0) translate(-50%, -100%); --chip-accent: {lbl.color};"
          onclick={() => handleLabelClick(lbl.id)}
        >
          <span class="chip-dot"></span>
          <span class="chip-name">{lbl.name}</span>
          {#if lbl.priority === 0 || lbl.active}
            <span class="chip-sub">{lbl.subtitle}</span>
          {/if}
        </button>
      {/each}
    </div>
  {/if}

  <!-- Top HUD Bar: Brand/KPIs Left + Camera Focus & Actions Right -->
  <div class="hud-top">
    <div class="hud-brand-panel glass">
      <div class="hud-title-row">
        <span class="eyebrow-dot" class:projected={growth.isProjected}></span>
        <h1>Scruple 3D Ecosystem</h1>
        <span class="phase-pill" class:projected={growth.isProjected} class:live={growth.isLive}>
          {growth.phaseLabel}
        </span>
      </div>
      <div class="hud-kpis mono">
        <button type="button" class="kpi" onclick={() => { selectPreset('blockchain'); handleLabelClick('blockchain'); }}>
          <span class="kpi-label">L1 Nodes</span>
          <strong class="accent">{formatCount(growth.nodeCount)}</strong>
          <span class="kpi-sub">{formatCount(growth.reachableCount)} reachable · {growth.countryCount} nations</span>
        </button>
        <button type="button" class="kpi" onclick={() => { selectPreset('blockchain'); handleLabelClick('blockchain'); }}>
          <span class="kpi-label">Chain Tip</span>
          <strong>#{formatCount(growth.height)}</strong>
          <span class="kpi-sub">℈ {formatCount(growth.supplyXsl)} XSL</span>
        </button>
        <button type="button" class="kpi" onclick={() => { selectPreset('mining'); handleLabelClick('solo-miners'); }}>
          <span class="kpi-label">Hashrate</span>
          <strong class="amber">{formatHashrate(growth.hashrateHps)}</strong>
          <span class="kpi-sub">{growth.activePoolCount} pools · {(data?.mining?.soloSharePct ?? 72.5).toFixed(0)}% solo</span>
        </button>
        <button type="button" class="kpi" onclick={() => { selectPreset('ecash'); handleLabelClick('mint-primary'); }}>
          <span class="kpi-label">eCash L2</span>
          <strong class="violet">
            {growth.activeMintCount} {growth.activeMintCount === 1 ? 'Mint' : 'Mints'}
          </strong>
          <span class="kpi-sub">
            {growth.mintActive
              ? `${data?.mint?.threshold ?? 4}-of-${data?.mint?.guardians_total ?? 5} Guardians`
              : 'Pre-launch'}
          </span>
        </button>
        <button type="button" class="kpi kpi-activating" onclick={() => { selectPreset('sidechains'); handleLabelClick('sidechain-sterling'); }}>
          <span class="kpi-label">
            <span class="activating-dot" aria-hidden="true"></span>
            Privacy L2
          </span>
          <strong class="emerald">
            {growth.sidechainActive ? 'Sterling ZK' : 'Pre-launch'}
          </strong>
          <span class="kpi-sub activating-sub">
            {growth.sidechainActive ? 'Activating · Voting' : 'SIP-0303 Sidechain'}
          </span>
        </button>
      </div>
    </div>

    <div class="hud-controls-col">
      <div class="preset-bar glass" role="toolbar" aria-label="Camera views">
        {#each [
          { id: 'overview', label: 'Overview' },
          { id: 'blockchain', label: 'Blockchain' },
          { id: 'sidechains', label: 'Sterling ZK' },
          { id: 'ecash', label: 'eCash Bank' },
          { id: 'wallets', label: 'Wallets' },
          { id: 'mining', label: 'Miners' },
          { id: 'gaming', label: 'Gaming' },
          { id: 'apps', label: 'Apps' },
          { id: 'hardware', label: 'Hardware' }
        ] as preset}
          <button
            type="button"
            class="preset-btn"
            class:active={activePreset === preset.id}
            onclick={() => selectPreset(preset.id)}
          >
            {preset.label}
          </button>
        {/each}
      </div>

      <div class="action-bar glass">
        <button type="button" class="pulse-btn cyan" onclick={triggerBlock} title="Forge a new RandomX block from a miner into the blockchain">
          <span class="pulse-icon">◆</span> Forge Block
        </button>
        <button type="button" class="pulse-btn emerald" onclick={triggerZkProof} title="Simulate a Plonky3 FRI STARK shielded proof burst on Sterling Scruple">
          <span class="pulse-icon">◈</span> ZK Shield
        </button>
        <button type="button" class="pulse-btn violet" onclick={triggerEcash} title="Simulate a SIP-0002 STARK eCash swap & melt">
          <span class="pulse-icon">✦</span> eCash Burst
        </button>
        <span class="divider"></span>
        <button
          type="button"
          class="icon-btn"
          class:active={autoRotate}
          onclick={toggleAutoRotate}
          title="Toggle slow orbital camera"
        >
          Orbit
        </button>
        <button
          type="button"
          class="icon-btn"
          class:active={layers.labels}
          onclick={() => toggleLayer('labels')}
          title="Toggle 3D labels"
        >
          Labels
        </button>
        <button
          type="button"
          class="icon-btn"
          onclick={toggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen 3D view'}
        >
          {isFullscreen ? 'Exit' : 'Full'}
        </button>
      </div>
    </div>
  </div>

  <!-- Left Collapsible Legend & Layer Toggles -->
  <aside class="hud-legend glass" class:collapsed={!legendOpen} aria-label="Layers and legend">
    <button type="button" class="legend-head" onclick={() => (legendOpen = !legendOpen)}>
      <span>Layers &amp; Rails</span>
      <span class="caret">{legendOpen ? '−' : '+'}</span>
    </button>

    {#if legendOpen}
      <div class="legend-body">
        <div class="layer-toggles">
          {#each [
            { key: 'nodes', label: 'P2P Nodes & Gossip', color: '#00ddff' },
            { key: 'sidechains', label: 'Sterling Scruple (Activating · Voting)', color: '#38f29c' },
            { key: 'ecash', label: 'eCash Bank & Multisig Chain', color: '#c084fc' },
            { key: 'wallets', label: 'Hardware & App Wallets', color: '#38f29c' },
            { key: 'mining', label: 'Mining Rigs & Block Forge', color: '#ff9f00' },
            { key: 'gaming', label: 'Gaming Rooms & Casino', color: '#f472b6' },
            { key: 'apps', label: 'Apps & Infrastructure', color: '#60a5fa' },
            { key: 'hardware', label: 'ESP32 & Physical Devices', color: '#fbbf24' }
          ] as item}
            <button
              type="button"
              class="layer-row"
              class:off={!layers[item.key]}
              onclick={() => toggleLayer(item.key)}
            >
              <span class="swatch" style="background: {item.color};"></span>
              <span>{item.label}</span>
              <span class="state-tag">{layers[item.key] ? 'ON' : 'OFF'}</span>
            </button>
          {/each}
        </div>

        <div class="rail-legend">
          <div class="legend-subtitle">Wallet Connection Rails</div>
          <div class="rail-item">
            <span class="rail-dot" style="background: #38f29c; box-shadow: 0 0 8px #38f29c;"></span>
            <span><strong>Dual-Rail</strong> · L1 Chain + L2 eCash</span>
          </div>
          <div class="rail-item">
            <span class="rail-dot" style="background: #c084fc; box-shadow: 0 0 8px #c084fc;"></span>
            <span><strong>eCash Only</strong> · L2 STARK Mint</span>
          </div>
          <div class="rail-item">
            <span class="rail-dot" style="background: #00ddff; box-shadow: 0 0 8px #00ddff;"></span>
            <span><strong>Chain Only</strong> · L1 UTXO Node</span>
          </div>
        </div>

        <div class="source-note">
          <span class="live-dot"></span>
          <span>{sourceLabel}</span>
        </div>
      </div>
    {/if}
  </aside>

  <!-- Right Glassmorphic Inspector Drawer -->
  {#if selectedEntity}
    <aside class="inspector glass" aria-label="Selected entity details">
      <div class="inspector-head">
        <div>
          <span class="inspector-kind" style="color: {selectedEntity.color};">
            {selectedEntity.kind === 'blockchain'
              ? 'LAYER 1 · CONSENSUS'
              : selectedEntity.kind === 'sidechain'
                ? selectedEntity.meta?.sidechain?.status === 'ACTIVATING'
                  ? 'SIDECHAIN · ACTIVATING (VOTING)'
                  : 'SIDECHAIN · FULLY SHIELDED ZK-STARK'
                : selectedEntity.kind === 'zk-bridge'
                  ? selectedEntity.meta?.sidechain?.status === 'ACTIVATING'
                    ? 'L1 ↔ SIDECHAIN · SIP-0303 ACTIVATING'
                    : 'L1 ↔ SIDECHAIN · SIP-0303 VAULTV3'
                  : selectedEntity.kind === 'mint'
                    ? 'LAYER 2 · FEDERATED ECASH BANK'
                    : selectedEntity.kind === 'multisig'
                      ? 'L1 ↔ L2 · XSL2 MULTISIG CHAIN'
                      : selectedEntity.kind === 'guardian'
                        ? 'GUARDIAN KEY-TOWER · ML-DSA-65'
                        : selectedEntity.kind === 'wallet'
                          ? `WALLET · ${WALLET_RAILS[selectedEntity.meta?.wallet?.rail]?.shortLabel?.toUpperCase() || ''}`
                          : selectedEntity.kind === 'pool'
                            ? 'MINING POOL RIG · RANDOMX'
                            : selectedEntity.kind === 'solo'
                              ? 'SOLO CPU MINERS · RANDOMX'
                              : selectedEntity.kind === 'future-mint'
                                ? 'PROJECTED L2 BRANCH BANK'
                                : selectedEntity.kind === 'app'
                                  ? `ECOSYSTEM · ${(selectedEntity.meta?.app?.category || 'APP').toUpperCase()}`
                                  : selectedEntity.kind === 'hardware'
                                    ? 'PHYSICAL DEVICE · ESP32'
                                    : 'ECOSYSTEM INFRASTRUCTURE'}
          </span>
          <h2>{selectedEntity.name}</h2>
        </div>
        <button type="button" class="close-btn" onclick={closeInspector} aria-label="Close inspector">×</button>
      </div>

      <div class="inspector-body">
        {#if selectedEntity.kind === 'blockchain'}
          <p class="inspector-desc">
            Scruple’s Layer-1 post-quantum UTXO ledger powered by <strong>SQIsign Round-3 Level 1</strong> signatures,
            <strong>BLAKE3</strong> hashing, and <strong>RandomX</strong> CPU proof-of-work. The sphere’s radius and gossip
            mesh expand dynamically as network nodes grow.
          </p>
          <div class="stat-grid mono">
            <div class="stat-cell"><span>Height</span><strong>#{formatCount(growth.height)}</strong></div>
            <div class="stat-cell"><span>Emission</span><strong>1 XSL / 5m</strong></div>
            <div class="stat-cell"><span>Known Nodes</span><strong class="accent">{formatCount(growth.nodeCount)}</strong></div>
            <div class="stat-cell"><span>Reachable</span><strong class="emerald">{formatCount(growth.reachableCount)}</strong></div>
            <div class="stat-cell"><span>UTXOs</span><strong>{formatCount(data?.chain?.utxoCount ?? 0)}</strong></div>
            <div class="stat-cell"><span>Mempool</span><strong>{formatCount(data?.chain?.mempoolCount ?? 0)} txs</strong></div>
          </div>
          {#if data?.nodes?.summary?.countries?.length}
            <div class="mini-section">
              <div class="mini-title">Top Node Geographies ({data.nodes.summary.countryCount} countries)</div>
              <div class="country-bars">
                {#each data.nodes.summary.countries.slice(0, 5) as c}
                  <div class="country-row">
                    <span>{countryFlag(c.countryCode)} {c.country}</span>
                    <span class="mono muted">{c.count} ({c.sharePct.toFixed(0)}%)</span>
                  </div>
                {/each}
              </div>
            </div>
          {/if}
          <div class="inspector-links">
            <a class="cta-link" href={withBase('/analytics')}>Open Network Analytics →</a>
            <a class="cta-link ghost" href={withBase('/blocks')}>Browse Blocks</a>
          </div>

        {:else if selectedEntity.kind === 'sidechain'}
          {@const sc = selectedEntity.meta.sidechain}
          <div class="pill-row">
            {#if sc.status === 'ACTIVATING'}
              <div class="activating-pill">
                <span class="activating-dot" aria-hidden="true"></span>
                <span>ACTIVATING · VOTING</span>
              </div>
            {/if}
            <div class="rail-pill" style="--rail-c: {sc.color};">
              <span>{sc.privacyModel || 'Fully Shielded UTXO'}</span>
            </div>
          </div>
          {#if sc.status === 'ACTIVATING'}
            <div class="voting-banner">
              <div class="voting-banner-head mono">
                <span class="activating-dot" aria-hidden="true"></span>
                <strong>{sc.activation?.statusText || 'Voting in Progress'}</strong>
                <span class="voting-rpc-tag">RPC PENDING</span>
              </div>
              <p class="tiny muted">
                {sc.activation?.note ||
                  'SIP-0303 activation voting is currently underway. Live sidechain RPC telemetry will appear here once activated.'}
              </p>
            </div>
          {/if}
          <p class="inspector-desc">{sc.description}</p>
          <div class="stat-grid mono">
            <div class="stat-cell"><span>Status</span><strong class="amber">{sc.status === 'ACTIVATING' ? 'VOTING' : 'ACTIVE'}</strong></div>
            <div class="stat-cell"><span>RPC Feed</span><strong class="muted">{sc.activation?.rpcConnected ? 'Live' : 'Pending'}</strong></div>
            <div class="stat-cell"><span>Addresses</span><strong class="emerald">{sc.addressHrp || 'sxsl1…'}</strong></div>
            <div class="stat-cell"><span>Proof System</span><strong>Plonky3 STARK</strong></div>
            <div class="stat-cell"><span>Encryption</span><strong>{sc.encryption || 'ML-KEM-512'}</strong></div>
            <div class="stat-cell"><span>Block Cadence</span><strong>{sc.blockTimeSecs || 60}s / {sc.maxBlockSizeMb || 4} MB</strong></div>
          </div>
          {#if sc.features?.length}
            <div class="mini-section">
              <div class="mini-title">Zero-Knowledge &amp; Post-Quantum Architecture</div>
              <div class="feature-tags">
                {#each sc.features as feat}
                  <span class="feat-tag">{feat}</span>
                {/each}
              </div>
            </div>
          {/if}
          <div class="inspector-links">
            <button type="button" class="cta-link" onclick={triggerZkProof}>◈ Pulse ZK Proof</button>
            <button type="button" class="cta-link ghost" onclick={() => handleLabelClick('sterling-bridge')}>Inspect Vault Bridge →</button>
            {#if sc.url}
              <a class="cta-link ghost" href={sc.url} target="_blank" rel="noopener noreferrer">Repo ↗</a>
            {/if}
          </div>

        {:else if selectedEntity.kind === 'zk-bridge'}
          {@const sc = selectedEntity.meta.sidechain}
          {#if sc?.status === 'ACTIVATING'}
            <div class="activating-pill">
              <span class="activating-dot" aria-hidden="true"></span>
              <span>ACTIVATING · VOTING IN PROGRESS</span>
            </div>
          {/if}
          <p class="inspector-desc">
            Trustless 1:1 peg linking Scruple Layer 1 and <strong>{sc?.name || 'Sterling Scruple'}</strong> via
            <strong>SIP-0303 VaultV3</strong>: public L1 <code>VaultDeposit</code> coins convert directly into shielded
            Poseidon2 notes, epochs settle back to L1 with recursive <strong>Plonky3 FRI STARK</strong> validity proofs,
            and any holder can always exit unilaterally through the permissionless <strong>Forced Escape</strong> hatch.
          </p>
          <div class="stat-grid mono">
            <div class="stat-cell"><span>Activation</span><strong class="amber">{sc?.status === 'ACTIVATING' ? 'Voting' : 'Live'}</strong></div>
            <div class="stat-cell"><span>Peg Ratio</span><strong class="emerald">1 : 1 XSL</strong></div>
            <div class="stat-cell"><span>Trust Model</span><strong class="emerald">Zero Custodians</strong></div>
            <div class="stat-cell"><span>Exit Hatch</span><strong>Forced Escape</strong></div>
          </div>
          <div class="inspector-links">
            <button type="button" class="cta-link ghost" onclick={() => handleLabelClick('blockchain')}>← L1 Blockchain</button>
            <button type="button" class="cta-link" onclick={() => handleLabelClick('sidechain-sterling')}>Focus Sterling Mask →</button>
          </div>

        {:else if selectedEntity.kind === 'mint'}
          {@const mint = selectedEntity.meta.mint}
          <p class="inspector-desc">
            Live SIP-0002 post-quantum federated eCash mint using <strong>Winterfell FRI STARK</strong> proofs over
            depth-28 BLAKE3 Merkle trees and tiered <strong>xsl2:</strong> Cold/Hot multisig vaults on Scruple L1.
          </p>
          <div class="stat-grid mono">
            <div class="stat-cell"><span>Quorum</span><strong class="violet">{mint.threshold}-of-{mint.guardians_total} BFT</strong></div>
            <div class="stat-cell"><span>Status</span><strong class="emerald">{mint.status}</strong></div>
            <div class="stat-cell"><span>BFT Epoch</span><strong>#{formatCount(mint.epoch_id)}</strong></div>
            <div class="stat-cell"><span>Swap Fee</span><strong>{mint.swap_fee_grains} grain</strong></div>
            <div class="stat-cell"><span>Hot Pool Cap</span><strong>{formatXsl(mint.hot_pool_cap_grains)}</strong></div>
            <div class="stat-cell"><span>Melt Batch</span><strong>{mint.melt_batch_interval_secs}s</strong></div>
          </div>

          <div class="mini-section">
            <div class="mini-title">5 Active Guardians (3M &gt; 2N Quorum)</div>
            <div class="guardian-list">
              {#each mint.guardians ?? [] as g}
                <button
                  type="button"
                  class="guardian-row"
                  onclick={() => handleLabelClick(`guardian-${g.guardian_id}`)}
                >
                  <span class="g-status" class:online={g.online !== false}></span>
                  <span class="g-name">{g.name}</span>
                  <span class="mono muted tiny">{g.latencyMs ? `${g.latencyMs}ms` : 'active'}</span>
                </button>
              {/each}
            </div>
          </div>

          <div class="inspector-links">
            <a class="cta-link" href={mint.url} target="_blank" rel="noopener noreferrer">Open Mint Gateway ↗</a>
          </div>

        {:else if selectedEntity.kind === 'multisig'}
          {@const mint = selectedEntity.meta.mint}
          <p class="inspector-desc">
            The Federated eCash Bank is cryptographically chained to Scruple Layer 1 through a native
            <strong>{mint.threshold}-of-{mint.guardians_total} SQIsign (<code>xsl2:</code>) Multisig Vault</strong>.
            User deposits flow straight into air-gapped <strong>Cold Reserve</strong> vaults (~90–95%), while a
            rate-limited <strong>Hot Payout Pool</strong> handles batched melts back to L1.
          </p>
          <div class="stat-grid mono">
            <div class="stat-cell"><span>Threshold</span><strong class="amber">{mint.threshold}-of-{mint.guardians_total} xsl2:</strong></div>
            <div class="stat-cell"><span>Hot Pool Cap</span><strong>{formatXsl(mint.hot_pool_cap_grains)}</strong></div>
            <div class="stat-cell"><span>Hourly Limit</span><strong>{formatXsl(mint.hot_hourly_rate_limit_grains)}</strong></div>
            <div class="stat-cell"><span>Daily Limit</span><strong>{formatXsl(mint.hot_daily_rate_limit_grains)}</strong></div>
          </div>
          <div class="inspector-links">
            <button type="button" class="cta-link ghost" onclick={() => handleLabelClick('blockchain')}>← L1 Blockchain</button>
            <button type="button" class="cta-link" onclick={() => handleLabelClick('mint-primary')}>Inspect Vault Bank →</button>
          </div>

        {:else if selectedEntity.kind === 'guardian'}
          {@const g = selectedEntity.meta.guardian}
          {@const mint = selectedEntity.meta.mint}
          <p class="inspector-desc">
            Independent guardian server participating in the <strong>{mint.threshold}-of-{mint.guardians_total} ML-DSA-65 BFT</strong> consensus
            ring and distributed partial SQIsign <code>xsl2:</code> vault signing. Holds only its own hot key—zero cold seeds on online servers.
          </p>
          <div class="stat-grid mono">
            <div class="stat-cell"><span>Guardian ID</span><strong class="violet">#{g.guardian_id}</strong></div>
            <div class="stat-cell"><span>Status</span><strong class={g.online !== false ? 'emerald' : 'red'}>{g.online !== false ? 'ONLINE' : 'UNREACHABLE'}</strong></div>
            <div class="stat-cell"><span>Latency</span><strong>{g.latencyMs ? `${g.latencyMs} ms` : '—'}</strong></div>
            <div class="stat-cell"><span>Quorum Role</span><strong>{mint.threshold}-of-{mint.guardians_total}</strong></div>
          </div>
          <div class="inspector-links">
            <button type="button" class="cta-link ghost" onclick={() => handleLabelClick('mint-primary')}>← Parent Mint</button>
            {#if g.url}
              <a class="cta-link" href={g.url} target="_blank" rel="noopener noreferrer">Endpoint ↗</a>
            {/if}
          </div>

        {:else if selectedEntity.kind === 'wallet'}
          {@const w = selectedEntity.meta.wallet}
          {@const rail = WALLET_RAILS[w.rail]}
          <div class="rail-pill" style="--rail-c: {rail.color};">
            <span>{rail.label}</span>
          </div>
          <p class="inspector-desc">{w.description}</p>
          <div class="mini-section">
            <div class="mini-title">Connected Network Paths</div>
            <div class="conn-chips">
              {#if w.connectsTo.includes('blockchain')}
                <button type="button" class="conn-chip cyan" onclick={() => handleLabelClick('blockchain')}>L1 Blockchain Sphere</button>
              {/if}
              {#if w.connectsTo.includes('app-electuary')}
                <button type="button" class="conn-chip cyan" onclick={() => handleLabelClick('app-electuary')}>Electuary → L1 Chain</button>
              {/if}
              {#if w.connectsTo.includes('mint-primary')}
                <button type="button" class="conn-chip violet" onclick={() => handleLabelClick('mint-primary')}>L2 eCash Mint (5 Guardians)</button>
              {/if}
            </div>
          </div>
          <div class="mini-section">
            <div class="mini-title">Key Capabilities</div>
            <div class="feature-tags">
              {#each w.features ?? [] as feat}
                <span class="feat-tag">{feat}</span>
              {/each}
            </div>
          </div>
          <div class="inspector-links">
            <a class="cta-link" href={w.url} target="_blank" rel="noopener noreferrer">View Project ↗</a>
          </div>

        {:else if selectedEntity.kind === 'pool'}
          {@const p = selectedEntity.meta.pool}
          <p class="inspector-desc">
            {p.notes || `${p.name} is a verified Scruple RandomX PPLNS mining pool (${p.region_label}).`}
          </p>
          <div class="stat-grid mono">
            <div class="stat-cell"><span>Hashrate</span><strong class="amber">{formatHashrate(p.stats?.hashrate_hps)}</strong></div>
            <div class="stat-cell"><span>Net Share</span><strong>{(p.stats?.network_share_pct ?? 0).toFixed(2)}%</strong></div>
            <div class="stat-cell"><span>Miners / Workers</span><strong>{formatCount(p.stats?.miners ?? 0)} / {formatCount(p.stats?.workers ?? 0)}</strong></div>
            <div class="stat-cell"><span>Pool Fee</span><strong>{p.fee_pct ?? 1}%</strong></div>
            <div class="stat-cell"><span>Blocks Found</span><strong>{formatCount(p.stats?.blocks_found ?? 0)}</strong></div>
            <div class="stat-cell"><span>Decent. Score</span><strong class="emerald">{p.decentralization?.score ?? 85}/100</strong></div>
          </div>
          <div class="mini-section">
            <div class="mini-title">Region &amp; Payouts</div>
            <div class="small muted">{p.region_label || 'Global'} · Min payout {p.min_payout_xsl} XSL · {p.payout_scheme || 'PPLNS'}</div>
          </div>
          <div class="inspector-links">
            {#if p.website}
              <a class="cta-link" href={p.website} target="_blank" rel="noopener noreferrer">Open Pool ↗</a>
            {/if}
            <a class="cta-link ghost" href="https://pools.scruple.money" target="_blank" rel="noopener noreferrer">Scruple Pools ↗</a>
          </div>

        {:else if selectedEntity.kind === 'solo'}
          <p class="inspector-desc">
            Scruple uses <strong>RandomX</strong> CPU proof-of-work so everyday laptops, desktops, and Android phones
            can mine directly into their own wallets without warehouse ASICs—keeping solo mining dominant and healthy.
          </p>
          <div class="stat-grid mono">
            <div class="stat-cell"><span>Solo Share</span><strong class="amber">{(data?.mining?.soloSharePct ?? 72.5).toFixed(1)}%</strong></div>
            <div class="stat-cell"><span>Solo Hashrate</span><strong>{formatHashrate(data?.mining?.soloHashrateHps)}</strong></div>
            <div class="stat-cell"><span>Network HHI</span><strong class="emerald">{formatCount(data?.mining?.hhiNetwork ?? 443)} ({data?.mining?.hhiNetworkLabel ?? 'Healthy'})</strong></div>
            <div class="stat-cell"><span>Tracked Pools</span><strong>{data?.mining?.activePools ?? 8} online</strong></div>
          </div>
          <div class="inspector-links">
            <a class="cta-link" href={withBase('/analytics')}>Mining Analytics →</a>
            <a class="cta-link ghost" href="https://pools.scruple.money" target="_blank" rel="noopener noreferrer">Pool Picker ↗</a>
          </div>

        {:else if selectedEntity.kind === 'future-mint'}
          {@const fm = selectedEntity.meta.futureMint}
          <p class="inspector-desc">
            Projected future federated mint illustrating how Scruple scales horizontally on Layer 2: multiple independent
            <strong>{fm.threshold}-of-{fm.guardians_total}</strong> federations interconnected via post-quantum
            <strong>BLAKE3 + SQIsign atomic HTLC swaps</strong>.
          </p>
          <div class="inspector-links">
            <button type="button" class="cta-link ghost" onclick={() => jumpToProgress(LIVE_TIMELINE_PROGRESS)}>Return to Live Network</button>
          </div>

        {:else if selectedEntity.kind === 'app'}
          {@const app = selectedEntity.meta.app}
          <p class="inspector-desc">{app.description}</p>
          <div class="mini-section">
            <div class="mini-title">Category</div>
            <div class="small muted">{app.category}</div>
          </div>
          <div class="inspector-links">
            <a class="cta-link" href={app.url} target="_blank" rel="noopener noreferrer">Visit {app.name} ↗</a>
          </div>

        {:else if selectedEntity.kind === 'hardware'}
          {@const hw = selectedEntity.meta.hardware}
          <p class="inspector-desc">{hw.description}</p>
          <div class="mini-section">
            <div class="mini-title">Category</div>
            <div class="small muted">{hw.category}</div>
          </div>
          {#if hw.features?.length}
            <div class="mini-section">
              <div class="mini-title">Firmware Sketches</div>
              <div class="feature-tags">
                {#each hw.features as feat}
                  <span class="feat-tag">{feat}</span>
                {/each}
              </div>
            </div>
          {/if}
          <div class="inspector-links">
            <a class="cta-link" href={hw.url} target="_blank" rel="noopener noreferrer">View Device ↗</a>
          </div>
        {/if}
      </div>
    </aside>
  {/if}

  <!-- Bottom Dock: Interactive Growth & Time-Travel Scrubber -->
  <div class="hud-bottom glass">
    <button
      type="button"
      class="play-btn"
      class:is-playing={playing}
      onclick={togglePlayback}
      aria-label={playing ? 'Pause growth timelapse' : 'Play growth timelapse'}
    >
      {playing ? '❚❚' : '▶'}
    </button>

    <div class="scrubber-main">
      <div class="scrubber-top">
        <span class="scrubber-title">
          Network Growth Explorer
          <span class="scrubber-hint">· Drag to watch L1 nodes expand, pools join, &amp; L2 mints scale</span>
        </span>
        <span class="scrubber-readout mono">
          <strong>{formatCount(growth.nodeCount)} nodes</strong>
          <span class="muted">· sphere {growth.blockchainRadius.toFixed(1)}u</span>
          {#if growth.isProjected}
            <span class="proj-tag">PROJECTED</span>
          {:else if growth.isLive}
            <span class="live-tag">LIVE</span>
          {:else}
            <span class="hist-tag">HISTORY</span>
          {/if}
        </span>
      </div>

      <div class="slider-wrap">
        <input
          type="range"
          min="0"
          max="1"
          step="0.004"
          value={timelineProgress}
          oninput={onScrub}
          aria-label="Scruple ecosystem growth timeline"
        />
        <div class="live-marker" style="left: {LIVE_TIMELINE_PROGRESS * 100}%;" title="Live Network Today"></div>
      </div>

      <div class="milestones">
        <button type="button" class:active={timelineProgress < 0.12} onclick={() => jumpToProgress(0.02)}>Genesis (4 nodes)</button>
        <button type="button" class:active={timelineProgress >= 0.22 && timelineProgress < 0.42} onclick={() => jumpToProgress(0.32)}>Pools &amp; Wallets</button>
        <button type="button" class:active={timelineProgress >= 0.42 && timelineProgress < 0.65} onclick={() => jumpToProgress(0.52)}>eCash Mint Launch</button>
        <button type="button" class="live-jump" class:active={growth.isLive} onclick={() => jumpToProgress(LIVE_TIMELINE_PROGRESS)}>● Live Now</button>
        <button type="button" class:active={growth.isProjected} onclick={() => jumpToProgress(0.95)}>Future 8× Scale</button>
      </div>
    </div>
  </div>
</div>

<style>
  .universe-stage {
    position: relative;
    width: 100%;
    height: calc(100vh - var(--header-h));
    min-height: 620px;
    background: radial-gradient(circle at 38% 45%, #121830 0%, #090b15 72%);
    overflow: hidden;
    user-select: none;
  }

  .universe-stage.is-fullscreen {
    height: 100vh;
  }

  .canvas-mount {
    position: absolute;
    inset: 0;
    cursor: grab;
  }

  .canvas-mount:active {
    cursor: grabbing;
  }

  .glass {
    background: rgba(15, 18, 34, 0.74);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    box-shadow: 0 10px 34px rgba(0, 0, 0, 0.48);
  }

  /* Floating 3D Labels */
  .labels-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
    z-index: 8;
  }

  .label-chip {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.2rem 0.52rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(11, 14, 28, 0.76);
    color: var(--ink-2);
    font-size: 0.68rem;
    line-height: 1.2;
    white-space: nowrap;
    transition: border-color 140ms ease, background 140ms ease, opacity 140ms ease;
    will-change: transform;
  }

  .label-chip:hover,
  .label-chip.is-active {
    background: rgba(20, 26, 48, 0.94);
    border-color: var(--chip-accent, var(--accent));
    color: #fff;
    z-index: 20;
    box-shadow: 0 0 16px color-mix(in srgb, var(--chip-accent, #00ddff) 40%, transparent);
  }

  .label-chip.is-primary {
    padding: 0.28rem 0.68rem;
    font-size: 0.74rem;
    font-weight: 600;
    border-color: color-mix(in srgb, var(--chip-accent, #00ddff) 45%, rgba(255, 255, 255, 0.2));
  }

  .label-chip.kind-sidechain {
    animation: sterling-chip-pulse 2.6s ease-in-out infinite;
  }

  @keyframes sterling-chip-pulse {
    0%,
    100% {
      border-color: rgba(56, 242, 156, 0.35);
      box-shadow: 0 0 8px rgba(56, 242, 156, 0.14);
    }
    50% {
      border-color: rgba(255, 212, 59, 0.72);
      box-shadow: 0 0 18px rgba(56, 242, 156, 0.42);
    }
  }

  .chip-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--chip-accent, var(--accent));
    box-shadow: 0 0 8px var(--chip-accent, var(--accent));
    flex-shrink: 0;
  }

  .chip-sub {
    color: var(--muted);
    font-weight: 400;
    font-size: 0.62rem;
    padding-left: 0.25rem;
    border-left: 1px solid rgba(255, 255, 255, 0.14);
  }

  /* Top HUD */
  .hud-top {
    position: absolute;
    top: 1rem;
    left: 1rem;
    right: 1rem;
    z-index: 20;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.85rem;
    pointer-events: none;
  }

  .hud-brand-panel,
  .hud-controls-col {
    pointer-events: auto;
  }

  .hud-brand-panel {
    padding: 0.72rem 0.95rem;
    display: flex;
    flex-direction: column;
    gap: 0.58rem;
    max-width: 660px;
  }

  .hud-title-row {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
  }

  .hud-title-row h1 {
    font-size: 1.02rem;
    font-weight: 600;
    letter-spacing: -0.015em;
  }

  .eyebrow-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 10px var(--accent);
  }

  .eyebrow-dot.projected {
    background: #c084fc;
    box-shadow: 0 0 10px #c084fc;
  }

  .phase-pill {
    font-size: 0.64rem;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    padding: 0.14rem 0.48rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    color: var(--ink-2);
  }

  .phase-pill.live {
    background: rgba(24, 152, 59, 0.28);
    color: #5ef29e;
    border: 1px solid rgba(94, 242, 158, 0.35);
  }

  .phase-pill.projected {
    background: rgba(147, 57, 244, 0.32);
    color: #e9d5ff;
    border: 1px solid rgba(192, 132, 252, 0.4);
  }

  .hud-kpis {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.48rem;
  }

  .kpi {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    text-align: left;
    padding: 0.36rem 0.48rem;
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.025);
    transition: background 120ms ease, border-color 120ms ease;
  }

  .kpi:hover {
    background: rgba(255, 255, 255, 0.07);
    border-color: rgba(0, 221, 255, 0.35);
  }

  .kpi-label {
    font-family: var(--sans);
    font-size: 0.6rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }

  .kpi strong {
    font-size: 0.88rem;
    line-height: 1.25;
    color: var(--ink);
  }

  .kpi strong.amber {
    color: #ff9f00;
  }

  .kpi strong.violet {
    color: #c084fc;
  }

  .kpi strong.emerald {
    color: #38f29c;
  }

  .kpi-activating {
    border-color: rgba(56, 242, 156, 0.28);
    animation: sterling-kpi-pulse 2.6s ease-in-out infinite;
  }

  .kpi-activating .kpi-label {
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
  }

  .activating-sub {
    color: #ffd43b;
  }

  .activating-dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #38f29c;
    box-shadow: 0 0 10px #38f29c;
    flex-shrink: 0;
    animation: activating-dot-beat 1.8s ease-in-out infinite;
  }

  @keyframes activating-dot-beat {
    0%,
    100% {
      transform: scale(0.85);
      background: #38f29c;
      box-shadow: 0 0 6px rgba(56, 242, 156, 0.55);
    }
    50% {
      transform: scale(1.22);
      background: #ffd43b;
      box-shadow: 0 0 12px rgba(255, 212, 59, 0.9);
    }
  }

  @keyframes sterling-kpi-pulse {
    0%,
    100% {
      border-color: rgba(56, 242, 156, 0.22);
      background: rgba(56, 242, 156, 0.03);
    }
    50% {
      border-color: rgba(56, 242, 156, 0.55);
      background: rgba(56, 242, 156, 0.09);
    }
  }

  .pill-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }

  .activating-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    align-self: flex-start;
    padding: 0.22rem 0.6rem;
    border-radius: 999px;
    font-family: var(--mono);
    font-size: 0.66rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    color: #fde68a;
    border: 1px solid rgba(255, 212, 59, 0.55);
    background: rgba(255, 196, 0, 0.14);
    animation: sterling-kpi-pulse 2.4s ease-in-out infinite;
  }

  .voting-banner {
    padding: 0.6rem 0.72rem;
    border-radius: 7px;
    border: 1px solid rgba(56, 242, 156, 0.34);
    background: linear-gradient(
      135deg,
      rgba(56, 242, 156, 0.1) 0%,
      rgba(255, 212, 59, 0.08) 100%
    );
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
  }

  .voting-banner-head {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.72rem;
    color: var(--ink);
  }

  .voting-rpc-tag {
    margin-left: auto;
    font-size: 0.58rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    padding: 0.12rem 0.42rem;
    border-radius: 4px;
    background: rgba(255, 212, 59, 0.16);
    border: 1px solid rgba(255, 212, 59, 0.4);
    color: #fde68a;
  }

  .kpi-sub {
    font-family: var(--sans);
    font-size: 0.58rem;
    color: var(--dim);
    white-space: nowrap;
  }

  .hud-controls-col {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.5rem;
  }

  .preset-bar,
  .action-bar {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.32rem;
    flex-wrap: wrap;
  }

  .preset-btn,
  .icon-btn,
  .pulse-btn {
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-2);
    font-size: 0.72rem;
    font-weight: 500;
    padding: 0.32rem 0.6rem;
    transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
  }

  .preset-btn:hover,
  .icon-btn:hover {
    background: rgba(255, 255, 255, 0.08);
    color: #fff;
  }

  .preset-btn.active {
    background: rgba(0, 221, 255, 0.18);
    border-color: rgba(0, 221, 255, 0.45);
    color: var(--accent);
  }

  .icon-btn.active {
    background: rgba(147, 57, 244, 0.25);
    border-color: rgba(192, 132, 252, 0.45);
    color: #e9d5ff;
  }

  .pulse-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-weight: 600;
  }

  .pulse-btn.cyan {
    background: rgba(0, 221, 255, 0.14);
    border-color: rgba(0, 221, 255, 0.36);
    color: #67e8f9;
  }

  .pulse-btn.cyan:hover {
    background: rgba(0, 221, 255, 0.26);
    color: #fff;
  }

  .pulse-btn.emerald {
    background: rgba(56, 242, 156, 0.16);
    border-color: rgba(56, 242, 156, 0.42);
    color: #6ee7b7;
  }

  .pulse-btn.emerald:hover {
    background: rgba(56, 242, 156, 0.28);
    color: #fff;
  }

  .pulse-btn.violet {
    background: rgba(147, 57, 244, 0.2);
    border-color: rgba(192, 132, 252, 0.4);
    color: #e9d5ff;
  }

  .pulse-btn.violet:hover {
    background: rgba(147, 57, 244, 0.34);
    color: #fff;
  }

  .divider {
    width: 1px;
    height: 18px;
    background: rgba(255, 255, 255, 0.12);
    margin-inline: 0.2rem;
  }

  /* Left Legend & Layer Toggles */
  .hud-legend {
    position: absolute;
    left: 1rem;
    bottom: 6.4rem;
    z-index: 20;
    width: 248px;
    overflow: hidden;
  }

  .legend-head {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.58rem 0.8rem;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-size: 0.74rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }

  .legend-body {
    padding: 0 0.75rem 0.75rem;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .layer-toggles {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
    padding-top: 0.55rem;
  }

  .layer-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.28rem 0.4rem;
    border: 0;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.03);
    color: var(--ink-2);
    font-size: 0.72rem;
    text-align: left;
  }

  .layer-row:hover {
    background: rgba(255, 255, 255, 0.08);
  }

  .layer-row.off {
    opacity: 0.45;
  }

  .swatch {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    flex-shrink: 0;
  }

  .state-tag {
    margin-left: auto;
    font-family: var(--mono);
    font-size: 0.58rem;
    color: var(--muted);
  }

  .rail-legend {
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    padding-top: 0.55rem;
    display: flex;
    flex-direction: column;
    gap: 0.34rem;
  }

  .legend-subtitle {
    font-size: 0.62rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }

  .rail-item {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.7rem;
    color: var(--ink-2);
  }

  .rail-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .source-note {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.65rem;
    color: var(--muted);
    padding-top: 0.45rem;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }

  /* Right Inspector Drawer */
  .inspector {
    position: absolute;
    top: 7.5rem;
    right: 1rem;
    bottom: 6.4rem;
    width: min(355px, calc(100vw - 2rem));
    z-index: 25;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    animation: slide-in 200ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  @keyframes slide-in {
    from {
      opacity: 0;
      transform: translateX(16px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }

  .inspector-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.9rem 1rem 0.75rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.09);
  }

  .inspector-kind {
    display: block;
    font-family: var(--mono);
    font-size: 0.6rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    margin-bottom: 0.2rem;
  }

  .inspector-head h2 {
    font-size: 1.12rem;
    font-weight: 600;
  }

  .close-btn {
    width: 28px;
    height: 28px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.04);
    color: var(--ink-2);
    font-size: 1.15rem;
    line-height: 1;
    display: grid;
    place-items: center;
  }

  .close-btn:hover {
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
  }

  .inspector-body {
    padding: 0.9rem 1rem;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .inspector-desc {
    font-size: 0.8rem;
    line-height: 1.5;
    color: var(--ink-2);
  }

  .inspector-desc code {
    font-family: var(--mono);
    font-size: 0.74rem;
    color: var(--accent);
  }

  .stat-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.45rem;
  }

  .stat-cell {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 6px;
    padding: 0.45rem 0.6rem;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  .stat-cell span {
    font-family: var(--sans);
    font-size: 0.62rem;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .stat-cell strong {
    font-size: 0.82rem;
    color: var(--ink);
  }

  .stat-cell strong.emerald {
    color: #38f29c;
  }

  .stat-cell strong.violet {
    color: #c084fc;
  }

  .stat-cell strong.amber {
    color: #ff9f00;
  }

  .mini-section {
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
  }

  .mini-title {
    font-size: 0.66rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .guardian-list,
  .country-bars {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }

  .guardian-row,
  .country-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.35rem 0.55rem;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.035);
    border: 1px solid rgba(255, 255, 255, 0.05);
    font-size: 0.76rem;
    color: var(--ink-2);
  }

  .guardian-row:hover {
    background: rgba(192, 132, 252, 0.14);
    border-color: rgba(192, 132, 252, 0.4);
    color: #fff;
  }

  .g-status {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--red);
    flex-shrink: 0;
  }

  .g-status.online {
    background: #38f29c;
    box-shadow: 0 0 8px #38f29c;
  }

  .g-name {
    font-family: var(--mono);
    font-size: 0.74rem;
    margin-right: auto;
  }

  .rail-pill {
    display: inline-flex;
    align-self: flex-start;
    padding: 0.22rem 0.6rem;
    border-radius: 999px;
    font-size: 0.7rem;
    font-weight: 600;
    color: var(--rail-c);
    border: 1px solid color-mix(in srgb, var(--rail-c) 50%, transparent);
    background: color-mix(in srgb, var(--rail-c) 14%, transparent);
  }

  .conn-chips,
  .feature-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .conn-chip {
    padding: 0.26rem 0.55rem;
    border-radius: 5px;
    font-size: 0.7rem;
    font-weight: 600;
    border: 1px solid transparent;
  }

  .conn-chip.cyan {
    background: rgba(0, 221, 255, 0.14);
    border-color: rgba(0, 221, 255, 0.4);
    color: #67e8f9;
  }

  .conn-chip.violet {
    background: rgba(147, 57, 244, 0.2);
    border-color: rgba(192, 132, 252, 0.45);
    color: #e9d5ff;
  }

  .feat-tag {
    font-size: 0.68rem;
    padding: 0.18rem 0.48rem;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.06);
    color: var(--ink-2);
  }

  .inspector-links {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-top: 0.2rem;
  }

  .cta-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.42rem 0.78rem;
    border-radius: 6px;
    font-size: 0.75rem;
    font-weight: 600;
    background: rgba(0, 221, 255, 0.18);
    border: 1px solid rgba(0, 221, 255, 0.45);
    color: #fff;
  }

  .cta-link:hover {
    background: rgba(0, 221, 255, 0.3);
    color: #fff;
  }

  .cta-link.ghost {
    background: rgba(255, 255, 255, 0.05);
    border-color: rgba(255, 255, 255, 0.14);
    color: var(--ink-2);
  }

  .cta-link.ghost:hover {
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
  }

  /* Bottom Time-Travel Growth Dock */
  .hud-bottom {
    position: absolute;
    left: 1rem;
    right: 1rem;
    bottom: 1rem;
    z-index: 22;
    padding: 0.65rem 0.9rem;
    display: flex;
    align-items: center;
    gap: 0.85rem;
    max-width: 960px;
    margin: 0 auto;
  }

  .play-btn {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    border: 1px solid rgba(0, 221, 255, 0.45);
    background: rgba(0, 221, 255, 0.16);
    color: #fff;
    font-size: 0.85rem;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    transition: background 140ms ease, transform 140ms ease;
  }

  .play-btn:hover {
    background: rgba(0, 221, 255, 0.32);
    transform: scale(1.04);
  }

  .play-btn.is-playing {
    background: rgba(147, 57, 244, 0.35);
    border-color: #c084fc;
  }

  .scrubber-main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .scrubber-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .scrubber-title {
    font-size: 0.74rem;
    font-weight: 600;
    color: var(--ink);
  }

  .scrubber-hint {
    font-weight: 400;
    color: var(--muted);
  }

  .scrubber-readout {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.72rem;
  }

  .live-tag,
  .proj-tag,
  .hist-tag {
    font-family: var(--sans);
    font-size: 0.58rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    padding: 0.1rem 0.4rem;
    border-radius: 3px;
  }

  .live-tag {
    background: var(--green-badge);
    color: #fff;
  }

  .proj-tag {
    background: var(--purple);
    color: #fff;
  }

  .hist-tag {
    background: rgba(255, 255, 255, 0.14);
    color: var(--ink-2);
  }

  .slider-wrap {
    position: relative;
    display: flex;
    align-items: center;
    height: 18px;
  }

  .slider-wrap input[type='range'] {
    width: 100%;
    appearance: none;
    height: 5px;
    border-radius: 999px;
    background: linear-gradient(90deg, #007cfa 0%, #00ddff 48%, #38f29c 72%, #c084fc 100%);
    outline: none;
    cursor: pointer;
  }

  .slider-wrap input[type='range']::-webkit-slider-thumb {
    appearance: none;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: #fff;
    border: 2px solid var(--accent);
    box-shadow: 0 0 12px rgba(0, 221, 255, 0.8);
  }

  .live-marker {
    position: absolute;
    top: 2px;
    width: 2px;
    height: 14px;
    background: #5ef29e;
    pointer-events: none;
    box-shadow: 0 0 8px #5ef29e;
  }

  .milestones {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .milestones button {
    border: 0;
    background: transparent;
    padding: 0.1rem 0.3rem;
    font-size: 0.65rem;
    color: var(--muted);
    border-radius: 4px;
  }

  .milestones button:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.08);
  }

  .milestones button.active {
    color: var(--accent);
    font-weight: 600;
  }

  .milestones button.live-jump {
    color: #5ef29e;
  }

  .webgl-fallback {
    position: absolute;
    inset: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    padding: 2rem;
    background: rgba(9, 11, 21, 0.92);
  }

  .fallback-card {
    max-width: 440px;
    padding: 1.4rem;
    border-radius: 8px;
    background: var(--panel);
    border: 1px solid var(--line-2);
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  @media (max-width: 1080px) {
    .hud-top {
      flex-direction: column;
      align-items: stretch;
    }

    .hud-controls-col {
      align-items: flex-start;
    }

    .hud-legend {
      display: none;
    }
  }

  /* Mobile: hide floating HUD cards completely so users get an unobstructed 3D viewport */
  @media (max-width: 820px) {
    .universe-stage {
      height: calc(100dvh - var(--header-h));
      min-height: 480px;
    }

    .hud-top,
    .hud-legend,
    .hud-bottom {
      display: none;
    }

    .label-chip {
      padding: 0.16rem 0.42rem;
      font-size: 0.62rem;
    }

    .label-chip.is-primary {
      padding: 0.2rem 0.5rem;
      font-size: 0.66rem;
    }

    .label-chip .chip-sub {
      display: none;
    }

    .inspector {
      top: auto;
      left: 0.65rem;
      right: 0.65rem;
      bottom: 0.65rem;
      max-height: 44vh;
      width: auto;
    }
  }
</style>
