<script>
  import EcosystemUniverse from '$lib/components/EcosystemUniverse.svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { WALLET_RAILS } from '$lib/ecosystem/catalog.js';
  import { formatCount, formatHashrate, formatXsl } from '$lib/format.js';
  import { withBase } from '$lib/paths.js';

  let { data } = $props();
  let universeRef = $state();

  let eco = $derived(data.ecosystem);
  let mint = $derived(eco?.mint);
  let pools = $derived(eco?.pools?.list ?? []);
  let mining = $derived(eco?.mining ?? {});
  let wallets = $derived(eco?.wallets ?? []);
  let apps = $derived(eco?.apps ?? []);
  let hardware = $derived(eco?.hardware ?? []);
  let sidechains = $derived(eco?.sidechains ?? []);
  let gamingApps = $derived(apps.filter((a) => /^Gaming/i.test(a.category || '')));
  let orbitingApps = $derived(apps.filter((a) => !/^Gaming/i.test(a.category || '')));

  let dualWallets = $derived(wallets.filter((w) => w.rail === 'dual'));
  let ecashWallets = $derived(wallets.filter((w) => w.rail === 'ecash'));
  let chainWallets = $derived(wallets.filter((w) => w.rail === 'chain'));

  function locateIn3D(entityId) {
    universeRef?.focusAndSelect(entityId);
  }
</script>

<SeoHead
  title="3D Ecosystem Universe · Scruple Explorer"
  description="Interactive 3D animated visualization of the Scruple (XSL) ecosystem: expanding Layer-1 blockchain node sphere, Sterling Scruple ZK-STARK shielded privacy sidechain, 5-guardian federated eCash mint, dual-rail and single-rail wallets, RandomX mining pools, gaming rooms and provably fair casino, ESP32 hardware devices, and network growth timeline."
/>

<section class="universe-hero" aria-label="3D Scruple Ecosystem Visualization">
  <EcosystemUniverse bind:this={universeRef} data={eco} />
</section>

<section class="container section ecosystem-atlas">
  <div class="section-head">
    <div>
      <span class="eyebrow">Interactive Atlas · Click any item to fly there in 3D</span>
      <h2>Scruple Ecosystem Architecture</h2>
    </div>
    <a class="mono small" href={withBase('/analytics')}>Full Chain Analytics →</a>
  </div>

  <!-- Zero-Knowledge Privacy Sidechains (Sterling Scruple) -->
  {#if sidechains.length > 0}
    <div class="atlas-block">
      <div class="atlas-head">
        <h3>Zero-Knowledge Privacy Sidechains</h3>
        <span class="muted small">Trustless SIP-0303 STARK-verified sidechains pegged 1:1 to Scruple Layer 1</span>
      </div>
      {#each sidechains as sc}
        <div class="box sterling-card" style="--sc-c: {sc.color}; --sc-accent: {sc.accentColor || '#ff2a6d'};">
          <div class="box-title">
            <span>
              <span class="pool-dot" style="background: {sc.color}; box-shadow: 0 0 8px {sc.color};"></span>
              {sc.name}
            </span>
            <div class="entity-actions">
              <button type="button" class="locate-btn" onclick={() => locateIn3D(sc.id)}>Focus Mask in 3D ↑</button>
              <button type="button" class="locate-btn" onclick={() => locateIn3D('sterling-bridge')}>Vault Bridge ↑</button>
              {#if sc.url}
                <a class="ext-btn" href={sc.url} target="_blank" rel="noopener noreferrer">↗</a>
              {/if}
            </div>
          </div>

          <div class="mint-meta-row">
            {#if sc.status === 'ACTIVATING'}
              <span class="activating-badge">
                <span class="activating-pulse-dot" aria-hidden="true"></span>
                ACTIVATING · VOTING
              </span>
            {/if}
            <span class="val-pill green sm">{sc.privacyModel}</span>
            <span class="badge dim">{sc.protocol}</span>
            <span class="mono small muted">{sc.addressHrp} · {sc.blockTimeSecs}s / {sc.maxBlockSizeMb} MB ({sc.peakTps})</span>
          </div>

          {#if sc.status === 'ACTIVATING'}
            <div class="atlas-voting-note small">
              <strong class="mono">{sc.activation?.statusText || 'Voting in Progress'}</strong>
              <span class="muted">· {sc.activation?.note || 'Live sidechain RPC telemetry will appear once activated.'}</span>
            </div>
          {/if}

          <p class="small muted">{sc.description}</p>

          <div class="feature-tags">
            {#each sc.features ?? [] as feat}
              <span class="feat-tag">{feat}</span>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  {/if}

  <!-- Wallets by Connection Rail -->
  <div class="atlas-block">
    <div class="atlas-head">
      <h3>Wallets by Layer Connection</h3>
      <span class="muted small">Visualized in 3D with color-coded energy conduits to Layer 1 and Layer 2</span>
    </div>
    <div class="grid-3">
      {#each [
        { rail: WALLET_RAILS.dual, list: dualWallets },
        { rail: WALLET_RAILS.ecash, list: ecashWallets },
        { rail: WALLET_RAILS.chain, list: chainWallets }
      ] as group}
        <div class="box rail-card" style="--rail-c: {group.rail.color};">
          <div class="box-title">
            <span>
              <span class="rail-dot-lg"></span>
              {group.rail.label}
            </span>
            <span class="badge dim">{group.list.length}</span>
          </div>
          <p class="small muted rail-desc">{group.rail.description}</p>
          <div class="entity-list">
            {#each group.list as w}
              <div class="entity-row">
                <div class="entity-info">
                  <strong>{w.name}</strong>
                  <span class="tiny muted">{w.platform} · {w.tagline}</span>
                </div>
                <div class="entity-actions">
                  <button type="button" class="locate-btn" onclick={() => locateIn3D(w.id)}>3D ↑</button>
                  <a class="ext-btn" href={w.url} target="_blank" rel="noopener noreferrer">↗</a>
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </div>

  <!-- Layer 2 Federated eCash Mint & 5 Guardians + Mining Decentralization -->
  <div class="grid-2 atlas-block">
    <div class="box">
      <div class="box-title">
        <span>Layer-2 Federated eCash Mint</span>
        <button type="button" class="locate-btn" onclick={() => locateIn3D('mint-primary')}>Focus Mint in 3D ↑</button>
      </div>
      {#if mint}
        <div class="mint-summary">
          <div class="mint-meta-row">
            <span class="val-pill purple sm">{mint.threshold}-of-{mint.guardians_total} ML-DSA-65 BFT</span>
            <span class="val-pill green sm">{mint.status}</span>
            <span class="mono small muted">{mint.host}</span>
          </div>
          <p class="small muted">
            SIP-0002 post-quantum eCash using Winterfell FRI STARKs over depth-28 BLAKE3 Merkle trees and tiered
            <code>xsl2:</code> Cold Reserve (~90–95%) + capped Hot Payout Pool ({formatXsl(mint.hot_pool_cap_grains)} cap).
          </p>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Guardian</th>
                  <th>Status</th>
                  <th class="num">Latency</th>
                  <th class="num">3D</th>
                </tr>
              </thead>
              <tbody>
                {#each mint.guardians ?? [] as g}
                  <tr>
                    <td class="mono muted">G{g.guardian_id}</td>
                    <td>
                      <a href={g.url} target="_blank" rel="noopener noreferrer" class="mono">{g.name}</a>
                    </td>
                    <td>
                      <span class="badge {g.online !== false ? 'green' : 'red'}">
                        {g.online !== false ? 'online' : 'offline'}
                      </span>
                    </td>
                    <td class="num mono muted">{g.latencyMs ? `${g.latencyMs} ms` : '—'}</td>
                    <td class="num">
                      <button type="button" class="locate-btn" onclick={() => locateIn3D(`guardian-${g.guardian_id}`)}>Fly ↑</button>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      {/if}
    </div>

    <div class="box">
      <div class="box-title">
        <span>RandomX Mining &amp; Pool Distribution</span>
        <button type="button" class="locate-btn" onclick={() => locateIn3D('solo-miners')}>Focus Mining in 3D ↑</button>
      </div>

      <div class="mining-split-bar" aria-label="Solo vs Pool hashrate distribution">
        <div
          class="split-solo"
          style="width: {Math.max(5, Math.min(95, mining.soloSharePct ?? 72.5))}%;"
          title="Solo / Unknown CPU Miners: {(mining.soloSharePct ?? 72.5).toFixed(1)}%"
        >
          Solo {(mining.soloSharePct ?? 72.5).toFixed(1)}%
        </div>
        <div
          class="split-pools"
          style="width: {Math.max(5, Math.min(95, mining.trackedPoolSharePct ?? 27.5))}%;"
          title="Tracked Mining Pools: {(mining.trackedPoolSharePct ?? 27.5).toFixed(1)}%"
        >
          Pools {(mining.trackedPoolSharePct ?? 27.5).toFixed(1)}%
        </div>
      </div>

      <div class="mining-kpi-strip mono small">
        <span>Net Hashrate: <strong class="accent-2">{formatHashrate(mining.networkHashrateHps)}</strong></span>
        <span>HHI: <strong class="green">{formatCount(mining.hhiNetwork ?? 443)} ({mining.hhiNetworkLabel ?? 'Healthy'})</strong></span>
        <span>Pool Miners: <strong>{formatCount(mining.totalPoolMiners ?? 0)}</strong></span>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Pool</th>
              <th class="num">Hashrate</th>
              <th class="num">Share</th>
              <th class="num">Fee</th>
              <th class="num">3D</th>
            </tr>
          </thead>
          <tbody>
            {#each pools as p}
              <tr>
                <td>
                  <span class="pool-dot" style="background: {p.color};"></span>
                  <a href={p.website} target="_blank" rel="noopener noreferrer">{p.name}</a>
                  {#if p.directoryOnly}
                    <span class="badge dim" title={p.notes}>listed</span>
                  {/if}
                </td>
                <td class="num mono">{p.directoryOnly ? '—' : formatHashrate(p.stats?.hashrate_hps)}</td>
                <td class="num mono">{p.directoryOnly ? '—' : `${(p.stats?.network_share_pct ?? 0).toFixed(2)}%`}</td>
                <td class="num mono muted">{p.fee_pct ?? 1}%</td>
                <td class="num">
                  <button type="button" class="locate-btn" onclick={() => locateIn3D(`pool-${p.id}`)}>Fly ↑</button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </div>
  </div>

  <!-- Gaming Rooms & Provably Fair Arcade -->
  {#if gamingApps.length > 0}
    <div class="atlas-block">
      <div class="atlas-head">
        <h3>Gaming Rooms &amp; Provably Fair Arcade</h3>
        <span class="muted small">Nostr poker rooms, eCash casino games, and community tables</span>
      </div>
      <div class="grid-2">
        {#each gamingApps as app}
          <div class="box app-card gaming-card" style="--card-c: {app.color};">
            <div class="app-card-head">
              <span class="pool-dot" style="background: {app.color};"></span>
              <strong>{app.name}</strong>
              <span class="badge dim">{app.category}</span>
            </div>
            <p class="small muted">{app.description}</p>
            <div class="app-card-actions">
              <button type="button" class="locate-btn" onclick={() => locateIn3D(app.id)}>Locate in 3D ↑</button>
              <a class="small" href={app.url} target="_blank" rel="noopener noreferrer">Open ↗</a>
            </div>
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <!-- Physical Hardware Devices -->
  {#if hardware.length > 0}
    <div class="atlas-block">
      <div class="atlas-head">
        <h3>Physical Hardware &amp; ESP32 Devices</h3>
        <span class="muted small">Desk block clocks, node sentries, peer maps, and pay QR displays</span>
      </div>
      <div class="grid-2">
        {#each hardware as hw}
          <div class="box app-card">
            <div class="app-card-head">
              <span class="pool-dot" style="background: {hw.color};"></span>
              <strong>{hw.name}</strong>
              <span class="badge dim">{hw.category}</span>
            </div>
            <p class="small muted">{hw.description}</p>
            <div class="feature-tags">
              {#each hw.features ?? [] as feat}
                <span class="feat-tag">{feat}</span>
              {/each}
            </div>
            <div class="app-card-actions">
              <button type="button" class="locate-btn" onclick={() => locateIn3D(hw.id)}>Locate in 3D ↑</button>
              <a class="small" href={hw.url} target="_blank" rel="noopener noreferrer">Open ↗</a>
            </div>
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <!-- Orbiting Ecosystem Apps -->
  <div class="atlas-block">
    <div class="atlas-head">
      <h3>Orbiting Ecosystem Apps &amp; Infrastructure</h3>
      <span class="muted small">Indexing servers, explorers, community relays, P2P trading, faucets, and privacy tools</span>
    </div>
    <div class="grid-3">
      {#each orbitingApps as app}
        <div class="box app-card">
          <div class="app-card-head">
            <span class="pool-dot" style="background: {app.color};"></span>
            <strong>{app.name}</strong>
            <span class="badge dim">{app.category}</span>
          </div>
          <p class="small muted">{app.tagline}</p>
          <div class="app-card-actions">
            <button type="button" class="locate-btn" onclick={() => locateIn3D(app.id)}>Locate in 3D ↑</button>
            <a class="small" href={app.url} target="_blank" rel="noopener noreferrer">Open ↗</a>
          </div>
        </div>
      {/each}
    </div>
  </div>
</section>

<style>
  .universe-hero {
    width: 100%;
    border-bottom: 1px solid var(--line);
  }

  .ecosystem-atlas {
    display: flex;
    flex-direction: column;
    gap: 1.75rem;
  }

  .atlas-block {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .atlas-block.grid-2 {
    display: grid;
  }

  .atlas-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .rail-card {
    border-top: 2px solid var(--rail-c);
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .rail-dot-lg {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--rail-c);
    box-shadow: 0 0 10px var(--rail-c);
  }

  .rail-desc {
    line-height: 1.45;
  }

  .entity-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .entity-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.55rem 0.65rem;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.05);
  }

  .entity-info {
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
    min-width: 0;
  }

  .entity-info strong {
    font-size: 0.86rem;
    color: var(--ink);
  }

  .entity-actions {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-shrink: 0;
  }

  .locate-btn {
    border: 1px solid rgba(0, 221, 255, 0.36);
    background: rgba(0, 221, 255, 0.1);
    color: var(--accent);
    border-radius: 4px;
    padding: 0.2rem 0.48rem;
    font-family: var(--mono);
    font-size: 0.68rem;
    font-weight: 600;
    transition: background 120ms ease, color 120ms ease;
  }

  .locate-btn:hover {
    background: rgba(0, 221, 255, 0.24);
    color: #fff;
  }

  .ext-btn {
    display: inline-grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 4px;
    border: 1px solid var(--line-2);
    color: var(--muted);
    font-size: 0.72rem;
  }

  .ext-btn:hover {
    color: #fff;
    border-color: var(--accent);
  }

  .mint-summary {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .mint-meta-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .mining-split-bar {
    display: flex;
    height: 26px;
    border-radius: 5px;
    overflow: hidden;
    font-family: var(--mono);
    font-size: 0.7rem;
    font-weight: 600;
    margin-bottom: 0.65rem;
  }

  .split-solo {
    background: linear-gradient(90deg, #b45309, #ff9f00);
    color: #11131f;
    display: flex;
    align-items: center;
    justify-content: center;
    white-space: nowrap;
    padding-inline: 0.5rem;
  }

  .split-pools {
    background: linear-gradient(90deg, #0284c7, #00ddff);
    color: #0b0e1c;
    display: flex;
    align-items: center;
    justify-content: center;
    white-space: nowrap;
    padding-inline: 0.5rem;
  }

  .mining-kpi-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.45rem 0.65rem;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.03);
    margin-bottom: 0.65rem;
  }

  .pool-dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    margin-right: 0.4rem;
    vertical-align: middle;
  }

  .app-card {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .app-card-head {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .app-card-head .badge {
    margin-left: auto;
  }

  .app-card-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: auto;
    padding-top: 0.35rem;
  }

  .gaming-card {
    border-top: 2px solid var(--card-c, #f472b6);
    background:
      radial-gradient(circle at 100% 0%, color-mix(in srgb, var(--card-c, #f472b6) 14%, transparent), transparent 55%),
      var(--bg-box, #171c2a);
  }

  .sterling-card {
    border-top: 2px solid var(--sc-c, #38f29c);
    display: flex;
    flex-direction: column;
    gap: 0.72rem;
    background:
      radial-gradient(circle at 0% 0%, color-mix(in srgb, var(--sc-c, #38f29c) 14%, transparent), transparent 52%),
      radial-gradient(circle at 100% 100%, color-mix(in srgb, var(--sc-accent, #ff2a6d) 10%, transparent), transparent 48%),
      var(--bg-box, #171c2a);
  }

  .activating-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.16rem 0.56rem;
    border-radius: 999px;
    font-family: var(--mono);
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    color: #fde68a;
    border: 1px solid rgba(255, 212, 59, 0.55);
    background: rgba(255, 196, 0, 0.14);
  }

  .activating-pulse-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #38f29c;
    box-shadow: 0 0 9px #38f29c;
    animation: atlas-vote-beat 1.8s ease-in-out infinite;
  }

  @keyframes atlas-vote-beat {
    0%,
    100% {
      transform: scale(0.85);
      background: #38f29c;
      box-shadow: 0 0 6px rgba(56, 242, 156, 0.6);
    }
    50% {
      transform: scale(1.22);
      background: #ffd43b;
      box-shadow: 0 0 12px rgba(255, 212, 59, 0.9);
    }
  }

  .atlas-voting-note {
    padding: 0.5rem 0.7rem;
    border-radius: 6px;
    border: 1px solid rgba(56, 242, 156, 0.28);
    background: rgba(56, 242, 156, 0.07);
    color: var(--ink);
  }

  .feature-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .feat-tag {
    font-size: 0.7rem;
    padding: 0.2rem 0.5rem;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.08);
    color: var(--ink-2);
  }

  @media (max-width: 960px) {
    .grid-3,
    .grid-2 {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
