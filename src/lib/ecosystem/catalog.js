/**
 * Curated Scruple (XSL / ℈) ecosystem catalog, fallback snapshots,
 * and deterministic growth-timeline math for the 3D Ecosystem Universe.
 *
 * Pure module — safe to import on both server and browser.
 */

export const WALLET_RAILS = {
  dual: {
    id: 'dual',
    label: 'Blockchain + eCash',
    shortLabel: 'Dual-Rail',
    color: '#38f29c',
    secondaryColor: '#00ddff',
    description: 'Supports both Layer-1 UTXO transactions and Layer-2 SIP-0002 post-quantum eCash.'
  },
  ecash: {
    id: 'ecash',
    label: 'eCash Only (L2)',
    shortLabel: 'eCash Only',
    color: '#c084fc',
    secondaryColor: '#9339f4',
    description: 'Connects exclusively to SIP-0002 federated eCash mints for instant, private STARK notes.'
  },
  chain: {
    id: 'chain',
    label: 'Blockchain Only (L1)',
    shortLabel: 'Chain Only',
    color: '#00ddff',
    secondaryColor: '#4c8dff',
    description: 'Connects directly to the Layer-1 Scruple UTXO blockchain (via full node, pruned node, or Electuary).'
  }
};

export const ECOSYSTEM_WALLETS = [
  // Dual-rail wallets (connected to BOTH L1 Blockchain sphere & L2 eCash Mint sphere)
  {
    id: 'scruple-android',
    name: 'Scruple Android',
    rail: 'dual',
    connectsTo: ['blockchain', 'mint-primary'],
    platform: 'Android (Kotlin / Compose)',
    tagline: 'Non-custodial HD wallet, mobile RandomX miner & SIP-0002 eCash',
    description:
      'Official Android wallet combining SQIsign L1 HD custody, coin control, native M-of-N multisig, embedded RandomX mobile mining, and built-in Mainnet eCash via scruple.grownostr.org.',
    features: ['SQIsign HD Wallet', 'SIP-0002 eCash', 'Mobile RandomX Miner', 'Embedded / RPC Node'],
    url: 'https://github.com/scruple-money/scruple-android',
    color: '#38f29c',
    launchedAtProgress: 0.34
  },
  {
    id: 'scruple-pay',
    name: 'ScruplePay',
    rail: 'dual',
    connectsTo: ['blockchain', 'mint-primary'],
    platform: 'Self-Hosted Server / Web',
    tagline: 'Ecash-first merchant checkout & dual-rail L1/L2 payment gateway',
    description:
      'Self-hosted Rust payment processor with instant 0-conf SIP-0002 eCash checkouts (down to 2 grains), watch-only cold L1 address pools, optional HD hot wallet, and mandatory TOTP 2FA.',
    features: ['Instant eCash Checkout', 'Watch-Only L1 Cold Pools', 'REST API & Webhooks', 'TOTP 2FA'],
    url: 'https://github.com/scruple-money/scruple-pay',
    color: '#2dd4bf',
    launchedAtProgress: 0.56
  },
  {
    id: 'scrumple',
    name: 'Scrumple',
    rail: 'dual',
    connectsTo: ['blockchain', 'mint-primary'],
    platform: 'Browser Extension (Chrome & Firefox)',
    tagline: 'SQIsign WASM browser wallet with xsl2 multisig & SIP-0002 eCash',
    description:
      'Community browser extension wallet exposing a window.scruple provider with SQIsign Round-3 WASM signing, v2 M-of-N multisig, and SIP-0002 federated eCash support.',
    features: ['SQIsign Round-3 WASM', 'v2 M-of-N Multisig', 'SIP-0002 eCash', 'window.scruple Provider'],
    url: 'https://git.vanderwarker.family/stephen/scrumple',
    color: '#38f29c',
    launchedAtProgress: 0.62
  },

  // eCash-only wallets (connected EXCLUSIVELY to the L2 eCash Mint sphere)
  {
    id: 'scruple-cash',
    name: 'scruple-cash',
    rail: 'ecash',
    connectsTo: ['mint-primary'],
    platform: 'CLI / Rust & Kotlin SDK',
    tagline: 'Pure-Rust multi-federation SIP-0002 STARK eCash wallet',
    description:
      'Reference eCash wallet and embeddable UniFFI SDK generating Winterfell FRI STARK proofs over BLAKE3 commitments, scashA bearer notes, 24-word recovery, and PQ cross-federation HTLC swaps.',
    features: ['Winterfell FRI STARKs', 'scashA Bearer Notes', 'ML-DSA-65 Quorum Verify', 'Cross-Mint HTLCs'],
    url: 'https://github.com/scruple-money/scruple-mint',
    color: '#c084fc',
    launchedAtProgress: 0.48
  },

  // Chain-only wallets (connected EXCLUSIVELY to the L1 Blockchain sphere)
  {
    id: 'scruple-core',
    name: 'Scruple Core',
    rail: 'chain',
    connectsTo: ['blockchain'],
    platform: 'Desktop GUI & CLI (Rust)',
    tagline: 'Reference full node, desktop wallet & CPU solo miner',
    description:
      'The canonical post-quantum Scruple full node bundled with scruple-gui and CLI wallet: SQIsign v1/v2 multisig, Dandelion++ relay, FSS-RBF fee bumping, and multi-threaded RandomX solo mining.',
    features: ['Full Validating Node', 'SQIsign Multisig (xsl2:)', 'Built-in Solo Miner', 'Dandelion++ Relay'],
    url: 'https://github.com/scruple-money/scruple',
    color: '#00ddff',
    launchedAtProgress: 0.0
  },
  {
    id: 'scruple-wallet',
    name: 'Scruple Wallet',
    rail: 'chain',
    connectsTo: ['blockchain'],
    platform: 'Desktop (Sparrow-style)',
    tagline: 'Sparrow-grade coin control, BYOE entropy & xsl2: multisig cosigning',
    description:
      'Standalone desktop wallet connecting over cookie-authenticated JSON-RPC with dice/coin BYOE seed generation, UTXO freezing/labeling, mempool fee presets, and offline PartialTx cosigning.',
    features: ['Coin Control & Freeze', 'BYOE Dice/Coin Seeds', 'Offline Cosigning', 'Argon2id Encryption'],
    url: 'https://github.com/scruple-money/scruple-wallet',
    color: '#38bdf8',
    launchedAtProgress: 0.22
  },
  {
    id: 'scruple-chrome',
    name: 'Scruple Chrome',
    rail: 'chain',
    connectsTo: ['blockchain'],
    platform: 'Chrome Extension (MV3)',
    tagline: 'Browser wallet with embedded aggressively-pruned node',
    description:
      'Minimal Chrome Manifest V3 extension wallet bringing quantum-safe XSL custody directly to the browser with an embedded aggressively-pruned client and WebSocket P2P bridge.',
    features: ['Chrome MV3 Side Panel', 'Pruned Node Sync', 'WS-P2P Bridge', 'Bech32m Addresses'],
    url: 'https://github.com/scruple-money/scruple-chrome',
    color: '#60a5fa',
    launchedAtProgress: 0.42
  },
  {
    id: 'garner-wallet',
    name: 'Garner Wallet',
    rail: 'chain',
    connectsTo: ['app-electuary'],
    viaBlockchain: true,
    platform: 'Android (Community)',
    tagline: 'Privacy-preserving mobile light wallet built on Electuary',
    description:
      'Community Android wallet that determines which payments belong to you locally on your phone via Electuary compact filtering—so servers never learn your addresses.',
    features: ['No Full Node Required', 'Client-Side Address Privacy', 'Powered by Electuary', 'Community Built'],
    url: 'https://github.com/Letdown2491/garner-wallet',
    color: '#7dd3fc',
    launchedAtProgress: 0.38
  },
  {
    id: 'garner-extension',
    name: 'Garner Wallet for Browsers',
    rail: 'chain',
    connectsTo: ['app-electuary'],
    viaBlockchain: true,
    platform: 'Chrome & Firefox Extension',
    tagline: 'Privacy-preserving browser wallet with Electuary address privacy',
    description:
      'Community browser extension sibling of Garner Wallet for Chrome and Firefox—servers never learn which addresses belong to you, powered by Electuary compact filtering.',
    features: ['Chrome + Firefox', 'Client-Side Address Privacy', 'Powered by Electuary', 'Community Built'],
    url: 'https://github.com/Letdown2491/garner-extension',
    color: '#7dd3fc',
    launchedAtProgress: 0.44
  }
];

export const ECOSYSTEM_APPS = [
  {
    id: 'app-electuary',
    name: 'Electuary',
    category: 'Light-Client Server',
    connectsTo: ['blockchain'],
    tagline: 'Private Electrum-style indexing server for mobile & light apps',
    description:
      'Rust, Kotlin & JavaScript light-client indexing stack that serves chain data without ever learning which addresses a wallet is watching. Powers Garner Wallet and its browser extension.',
    url: 'https://electuary.xyz',
    color: '#38bdf8',
    orbitAngle: -2.35,
    launchedAtProgress: 0.32
  },
  {
    id: 'app-explorer',
    name: 'Scruple Explorer',
    category: 'Block Explorer',
    connectsTo: ['blockchain'],
    tagline: 'Live chain telemetry, mempool visualizer & node analytics',
    description:
      'Official mainnet and testnet explorer tracking live blocks, fee percentiles, rich list, P2P node geography, mining pool attribution, and this 3D ecosystem map.',
    url: 'https://explorer.scruple.money',
    color: '#00ddff',
    orbitAngle: -1.45,
    launchedAtProgress: 0.14
  },
  {
    id: 'app-pools',
    name: 'Scruple Pools',
    category: 'Mining Monitor',
    connectsTo: ['mining-belt'],
    tagline: 'Live pool aggregator, HHI decentralization monitor & pool picker',
    description:
      'Real-time WebSocket aggregator polling all verified scruple-pool-v1 mining pools, tracking Solo vs Pool distribution, HHI concentration, and inverse-share pool recommendations.',
    url: 'https://pools.scruple.money',
    color: '#ff9f00',
    orbitAngle: -0.65,
    launchedAtProgress: 0.45
  },
  {
    id: 'app-talk',
    name: 'Scruple Talk',
    category: 'Community / Nostr',
    connectsTo: ['blockchain'],
    tagline: 'XSL-gated NIP-42/NIP-70 Nostr relay & community forum',
    description:
      'Spam-resistant Nostr relay and web forum gated by 5,000 grains of Scruple, uniting node operators, miners, and protocol builders.',
    url: 'https://talk.scruple.money',
    color: '#a78bfa',
    orbitAngle: 0.72,
    launchedAtProgress: 0.52
  },
  {
    id: 'app-p2p-trading',
    name: 'Scruple Talk P2P Trading Post',
    category: 'Exchange / P2P',
    connectsTo: ['blockchain'],
    tagline: 'Nostr-gated peer-to-peer XSL/BTC orderbook & settlement post',
    description:
      'Scruple Talk community trading post with an on-site orderbook for peer-to-peer Scruple (XSL) and Bitcoin (BTC) settlement coordination.',
    url: 'https://talk.scruple.money/c/p2p-trading',
    color: '#f59e0b',
    orbitAngle: 1.55,
    launchedAtProgress: 0.56
  },
  {
    id: 'app-graindrop',
    name: 'Graindrop',
    category: 'Faucet',
    connectsTo: ['blockchain'],
    tagline: 'Self-hosted PoW & Nostr WoT Scruple faucet',
    description:
      'Community faucet distributing test and starter grains with Bech32m validation, Proof-of-Work anti-spam, and Nostr Web-of-Trust gating.',
    url: 'https://github.com/scuba323/graindrop',
    color: '#34d399',
    orbitAngle: 2.38,
    launchedAtProgress: 0.58
  },
  {
    id: 'app-pow-faucet',
    name: 'Scruple PoW Faucet',
    category: 'Faucet / WebAssembly',
    connectsTo: ['blockchain'],
    tagline: 'Browser WebAssembly RandomX PoW faucet paying xsl1p addresses',
    description:
      'Browser-based Proof-of-Work faucet powered by Rust + WebAssembly RandomX (scruple-pool-v1), paying grains straight to xsl1p Bech32m addresses with no install or account.',
    url: 'https://faucet.xport.top',
    color: '#2dd4bf',
    orbitAngle: 2.62,
    launchedAtProgress: 0.60
  },
  {
    id: 'app-payjoin',
    name: 'Scruple PayJoin',
    category: 'Privacy / Payments',
    connectsTo: ['blockchain'],
    tagline: 'Experimental Rust two-party PayJoin prototype (local devnet)',
    description:
      'Experimental Rust prototype for two-party payments without a third-party coordinator or consensus changes; local devnet only and unaudited.',
    url: 'https://github.com/jrsd86/scruple-payjoin',
    color: '#a78bfa',
    orbitAngle: 2.95,
    launchedAtProgress: 0.61
  },
  {
    id: 'app-satoshi-stacks',
    name: 'Satoshi Stacks',
    category: 'Gaming / Poker Room',
    connectsTo: ['blockchain'],
    tagline: 'Nostr sign-in no-limit Texas Hold’em poker room',
    description:
      'Online no-limit Texas Hold’em poker room with Nostr sign-in, bringing peer tables and poker rooms to the Scruple community.',
    url: 'https://satoshistacks.com',
    color: '#22c55e',
    orbitAngle: 3.2,
    launchedAtProgress: 0.55
  },
  {
    id: 'app-casino',
    name: 'Scruple Casino',
    category: 'Gaming / eCash Casino',
    connectsTo: ['mint-primary'],
    tagline: 'Provably fair eCash casino — 11 games, instant STARK deposits',
    description:
      'Provably fair luxury casino powered by Scruple SIP-0002 eCash (scashA…) with Nostr sign-in and commit-reveal RNG: Blackjack, Roulette, Baccarat, Craps, Keno, Plinko, Mines, Dice, Limbo, Hi-Lo, Coinflip, and 3D Nostr Slots.',
    url: 'https://casino.utxo.one',
    color: '#f472b6',
    orbitAngle: 3.45,
    launchedAtProgress: 0.62
  }
];

export const ECOSYSTEM_HARDWARE = [
  {
    id: 'hw-ttgo-tdisplay',
    name: 'Scruple × TTGO T-Display',
    category: 'Hardware / ESP32 Devices',
    connectsTo: ['blockchain'],
    tagline: 'ESP32 firmware suite: block clock, node sentry, peer map, pay till & block art',
    description:
      'Community ESP32 firmware sketches for the LILYGO TTGO T-Display: XslChime block clock, XslWatch node sentry, XslMap peer topology, XslTill ScruplePay QR display, and XslGlyph block art.',
    features: ['XslChime Block Clock', 'XslWatch Node Sentry', 'XslMap Peer Topology', 'XslTill Pay QR', 'XslGlyph Block Art'],
    url: 'https://git.vanderwarker.family/has/',
    color: '#fbbf24',
    launchedAtProgress: 0.50
  }
];

export const ECOSYSTEM_SIDECHAINS = [
  {
    id: 'sidechain-sterling',
    name: 'Sterling Scruple',
    category: 'Privacy Sidechain · ZK-STARK',
    status: 'ACTIVATING',
    statusLabel: 'Activating · Voting',
    activation: {
      stage: 'voting',
      statusText: 'Voting in Progress',
      rpcConnected: false,
      note: 'SIP-0303 activation voting is currently underway on Scruple. Live sidechain RPC telemetry (height, vault peg balance, and shielded pool metrics) will stream here once activated.'
    },
    protocol: 'SIP-0303 VaultV3 · Plonky3 FRI STARK',
    privacyModel: 'Fully Shielded UTXO (Zcash-style)',
    bridgeModel: '1:1 Trustless STARK Vault + Forced Escape',
    addressHrp: 'sxsl1…',
    encryption: 'ML-KEM-512 (NIST Level 1)',
    proofSystem: 'Plonky3 Goldilocks FRI STARK (Zero Trusted Setup)',
    blockTimeSecs: 60,
    maxBlockSizeMb: 4,
    peakTps: '~27 TPS',
    treeDepth: 32,
    connectsTo: ['blockchain', 'mining-belt'],
    tagline: 'Fully private Zcash-grade post-quantum STARK shielded sidechain (1:1 XSL peg)',
    description:
      'Clean-slate, pure post-quantum privacy sidechain pegged 1:1 to Scruple L1 via trustless SIP-0303 VaultV3 STARK proofs and secured by RandomX merge-mining. Zero trusted setup and zero elliptic curves in state: every shielded note, Poseidon2 commitment, Nullifier IMT entry, invisible HTLC swap, and recursive block proof is verified with statistical-ZK Plonky3 FRI STARKs and ML-KEM-512 note encryption, with a permissionless unilateral Forced Escape hatch.',
    features: [
      'Fully Shielded (Zcash-Style)',
      'Plonky3 FRI STARKs (Zero Trusted Setup)',
      'ML-KEM-512 PQ Encryption',
      'SIP-0303 1:1 Trustless Vault',
      'Unilateral Forced Escape',
      'Invisible Shielded HTLCs',
      'RandomX Merge-Mined'
    ],
    url: 'https://github.com/scruple-money/dark-scruple',
    color: '#38f29c',
    silverColor: '#bccad8',
    accentColor: '#ff2a6d',
    launchedAtProgress: 0.66
  }
];

export const FALLBACK_MINT = {
  id: 'mint-primary',
  name: 'GrowNostr Mainnet Mint',
  host: 'scruple.grownostr.org',
  url: 'https://scruple.grownostr.org',
  federation_id: '927995125a1100a2e1ee6d56d048632008d18a52911047bec85b2f7ffbf0f9f5',
  network: 'mainnet',
  suite_id: 1,
  suite_name: 'PQ-STARK-BLAKE3 (Winterfell FRI)',
  status: 'ACTIVE',
  custody_mode: 'federated_xsl2_tiered',
  threshold: 4,
  guardians_total: 5,
  epoch_id: 41044,
  epoch_timestamp: 1797822406,
  swap_fee_grains: 1,
  min_melt_fee_reserve_grains: 5000,
  hot_pool_cap_grains: 25_000_000_000,
  hot_hourly_rate_limit_grains: 1_000_000_000,
  hot_daily_rate_limit_grains: 2_500_000_000,
  max_total_deposits_grains: 25_000_000_000,
  standard_confirmations: 1,
  melt_batch_interval_secs: 120,
  live: false,
  guardians: [
    {
      guardian_id: 1,
      name: 'satoshirouter',
      url: 'https://scruple.satoshirouter.com',
      online: true,
      latencyMs: null
    },
    {
      guardian_id: 2,
      name: 'grownostr',
      url: 'https://scruple.grownostr.org',
      online: true,
      latencyMs: null
    },
    {
      guardian_id: 3,
      name: 'nostrlobby',
      url: 'https://scruple.nostrlobby.com',
      online: true,
      latencyMs: null
    },
    {
      guardian_id: 4,
      name: 'scruple-eu',
      url: 'https://mint.scruple.eu',
      online: true,
      latencyMs: null
    },
    {
      guardian_id: 5,
      name: 'peekbtc',
      url: 'https://scruple.peekbtc.com',
      online: true,
      latencyMs: null
    }
  ]
};

export const FALLBACK_POOLS = [
  {
    id: 'scruple-eu',
    name: 'scruple.eu',
    website: 'https://scruple.eu/',
    region_label: 'Europe (Dublin, IE)',
    regions: ['EU'],
    color: '#78a47b',
    fee_pct: 1.0,
    min_payout_xsl: 0.01,
    status: 'online',
    stats: {
      hashrate_hps: 4_190_000,
      network_share_pct: 19.8,
      miners: 39,
      workers: 151,
      blocks_found: 253,
      avg_effort_pct: 106.0
    },
    decentralization: { recommended: true, score: 86 }
  },
  {
    id: 'mycelium',
    name: 'Mycelium Pool',
    website: 'https://pool.mycelium.social/',
    region_label: 'North America (St. Louis, US)',
    regions: ['US'],
    color: '#00ddff',
    fee_pct: 1.0,
    min_payout_xsl: 0.01,
    status: 'online',
    stats: {
      hashrate_hps: 1_450_000,
      network_share_pct: 6.9,
      miners: 18,
      workers: 54,
      blocks_found: 92,
      avg_effort_pct: 98.4
    },
    decentralization: { recommended: true, score: 91 }
  },
  {
    id: 'argonpool',
    name: 'Argonpool',
    website: 'https://argonpool.com/xsl/',
    region_label: 'North America (Los Angeles, US)',
    regions: ['US'],
    color: '#ff9f00',
    fee_pct: 1.0,
    min_payout_xsl: 0.01,
    status: 'online',
    stats: {
      hashrate_hps: 620_000,
      network_share_pct: 2.9,
      miners: 12,
      workers: 29,
      blocks_found: 41,
      avg_effort_pct: 102.0
    },
    decentralization: { recommended: true, score: 88 }
  },
  {
    id: 'shaving-kiwi',
    name: 'Shaving Kiwi Pool',
    website: 'https://pool.shaving.kiwi/',
    region_label: 'Global (Cloudflare Edge)',
    regions: ['GLOBAL'],
    color: '#9339f4',
    fee_pct: 0.99,
    min_payout_xsl: 0.1,
    status: 'online',
    stats: {
      hashrate_hps: 410_000,
      network_share_pct: 1.9,
      miners: 9,
      workers: 22,
      blocks_found: 24,
      avg_effort_pct: 95.0
    },
    decentralization: { recommended: true, score: 84 }
  },
  {
    id: 'spool-99kb',
    name: "Whoever's Scruple Pool",
    website: 'https://spool.99kb.zip/',
    region_label: 'North America (New York, US)',
    regions: ['US'],
    color: '#83fd00',
    fee_pct: 0.8,
    min_payout_xsl: 0.02,
    status: 'online',
    stats: {
      hashrate_hps: 280_000,
      network_share_pct: 1.3,
      miners: 6,
      workers: 14,
      blocks_found: 15,
      avg_effort_pct: 101.0
    },
    decentralization: { recommended: true, score: 90 }
  },
  {
    id: 'grainsreaper',
    name: 'GrainsReaper',
    website: 'https://pool.grainsreaper.com/',
    region_label: 'North America (Kansas City, US)',
    regions: ['US'],
    color: '#4c8dff',
    fee_pct: 0.9,
    min_payout_xsl: 0.001,
    status: 'online',
    stats: {
      hashrate_hps: 190_000,
      network_share_pct: 0.9,
      miners: 5,
      workers: 11,
      blocks_found: 9,
      avg_effort_pct: 99.0
    },
    decentralization: { recommended: true, score: 89 }
  },
  {
    id: 'scruplepool',
    name: 'ScruplePool.com',
    website: 'https://scruplepool.com/',
    region_label: 'Europe (Stockholm, SE)',
    regions: ['EU'],
    color: '#f472b6',
    fee_pct: 0.0,
    min_payout_xsl: 0.1,
    status: 'online',
    stats: {
      hashrate_hps: 140_000,
      network_share_pct: 0.7,
      miners: 4,
      workers: 8,
      blocks_found: 6,
      avg_effort_pct: 104.0
    },
    decentralization: { recommended: true, score: 92 }
  },
  {
    id: 'grains-reaper',
    name: 'Reaper Pool',
    website: 'https://grains.reaper.cash/',
    region_label: 'North America (Phoenix, US)',
    regions: ['US'],
    color: '#e2574c',
    fee_pct: 0.01,
    min_payout_xsl: 0.0001,
    status: 'online',
    stats: {
      hashrate_hps: 95_000,
      network_share_pct: 0.45,
      miners: 3,
      workers: 6,
      blocks_found: 3,
      avg_effort_pct: null
    },
    decentralization: { recommended: true, score: 87 }
  },
  {
    id: 'nostrwat',
    name: 'Nostr Scruple Pool',
    website: 'https://xsl.nostrwat.ch',
    region_label: 'Nostr / Global',
    regions: ['GLOBAL'],
    color: '#a78bfa',
    fee_pct: 1.0,
    min_payout_xsl: 0.01,
    status: 'online',
    directoryOnly: true,
    notes: 'Verified Scruple PPLNS pool (wss://xsl.nostrwat.ch/ws); live stats not yet indexed by pools.scruple.money.',
    stats: {
      hashrate_hps: 0,
      network_share_pct: 0,
      miners: 0,
      workers: 0,
      blocks_found: 0,
      avg_effort_pct: null
    },
    decentralization: { recommended: true, score: 88 }
  }
];

/**
 * Future federated eCash mints that appear when scrubbing into the
 * Projected Growth zone (> LIVE_PROGRESS = 0.72), illustrating
 * multi-federation PQ-HTLC atomic swap scaling.
 */
export const PROJECTED_FUTURE_MINTS = [
  {
    id: 'mint-projected-eu',
    name: 'EuroMint Federation (Projected)',
    threshold: 5,
    guardians_total: 7,
    appearAtProgress: 0.80,
    offset: [13.2, -5.2, -5.6],
    color: '#38bdf8'
  },
  {
    id: 'mint-projected-apac',
    name: 'Pacific Federation (Projected)',
    threshold: 4,
    guardians_total: 5,
    appearAtProgress: 0.90,
    offset: [11.0, 6.2, -6.5],
    color: '#f472b6'
  }
];

export const LIVE_TIMELINE_PROGRESS = 0.72;

/**
 * Compute the ecosystem state at any normalized timeline progress `t` in [0, 1]:
 * - `0.00 .. 0.72`: Historical growth from Genesis -> Live Network Today
 * - `0.72`: Exact Live Network snapshot
 * - `0.72 .. 1.00`: Projected Future Ecosystem Scale (2x..8x nodes, multi-mint HTLC mesh)
 */
export function computeGrowthState(data, rawProgress = LIVE_TIMELINE_PROGRESS) {
  const t = Math.max(0, Math.min(1, Number(rawProgress)));
  const isLivePoint = Math.abs(t - LIVE_TIMELINE_PROGRESS) < 0.012;
  const isProjected = t > LIVE_TIMELINE_PROGRESS + 0.012;

  const currentKnownNodes = Math.max(12, Number(data?.nodes?.summary?.totalKnown) || 85);
  const currentReachableNodes = Math.max(6, Number(data?.nodes?.summary?.reachableCount) || 21);
  const currentHeight = Math.max(100, Number(data?.chain?.tipHeight) || 4801);
  const currentHashrate = Math.max(100_000, Number(data?.mining?.networkHashrateHps) || 21_074_000);
  const currentCountries = Math.max(1, Number(data?.nodes?.summary?.countryCount) || 9);

  const history = Array.isArray(data?.timeline) ? data.timeline : [];

  let nodeCount;
  let reachableCount;
  let height;
  let hashrateHps;
  let countryCount;
  let timestamp = Math.floor(Date.now() / 1000);
  let activePoolCount;
  let mintActive;
  let activeMintCount;
  let sidechainActive;
  let activeSidechainCount;
  let phaseLabel;

  const totalPools = Math.max(1, (data?.pools?.list ?? FALLBACK_POOLS).length);
  const sidechains = Array.isArray(data?.sidechains) ? data.sidechains : ECOSYSTEM_SIDECHAINS;

  if (t <= LIVE_TIMELINE_PROGRESS) {
    const u = t / LIVE_TIMELINE_PROGRESS; // 0..1 across genesis..today
    // Sample real chain timeline points if available.
    if (history.length >= 2) {
      const idx = Math.min(history.length - 1, Math.floor(u * (history.length - 1)));
      const nextIdx = Math.min(history.length - 1, idx + 1);
      const frac = u * (history.length - 1) - idx;
      const p0 = history[idx];
      const p1 = history[nextIdx];
      height = Math.round((p0.height ?? 1) + ((p1.height ?? currentHeight) - (p0.height ?? 1)) * frac);
      hashrateHps =
        (p0.hashrate ?? currentHashrate * 0.05) +
        ((p1.hashrate ?? currentHashrate) - (p0.hashrate ?? currentHashrate * 0.05)) * frac;
      timestamp = Math.round((p0.ts ?? timestamp) + ((p1.ts ?? timestamp) - (p0.ts ?? timestamp)) * frac);
      if (p0.knownNodes && p1.knownNodes) {
        nodeCount = Math.round(p0.knownNodes + (p1.knownNodes - p0.knownNodes) * frac);
      } else {
        // Smooth organic S-curve from 4 genesis seed nodes -> currentKnownNodes
        const curve = Math.pow(u, 1.35);
        nodeCount = Math.max(4, Math.round(4 + (currentKnownNodes - 4) * curve));
      }
      if (p0.reachableNodes && p1.reachableNodes) {
        reachableCount = Math.round(p0.reachableNodes + (p1.reachableNodes - p0.reachableNodes) * frac);
      } else {
        reachableCount = Math.max(3, Math.round(3 + (currentReachableNodes - 3) * Math.pow(u, 1.25)));
      }
    } else {
      const curve = Math.pow(u, 1.35);
      height = Math.max(1, Math.round(1 + (currentHeight - 1) * u));
      hashrateHps = Math.max(50_000, currentHashrate * (0.04 + 0.96 * Math.pow(u, 1.6)));
      nodeCount = Math.max(4, Math.round(4 + (currentKnownNodes - 4) * curve));
      reachableCount = Math.max(3, Math.round(3 + (currentReachableNodes - 3) * Math.pow(u, 1.25)));
    }

    countryCount = Math.max(1, Math.round(1 + (currentCountries - 1) * Math.pow(u, 0.85)));
    activePoolCount = u < 0.16 ? 0 : Math.min(totalPools, Math.max(1, Math.round(((u - 0.14) / 0.86) * totalPools)));
    mintActive = t >= 0.44;
    activeMintCount = mintActive ? 1 : 0;
    activeSidechainCount = sidechains.filter((sc) => t >= (sc.launchedAtProgress ?? 0.66)).length;
    sidechainActive = activeSidechainCount > 0;

    if (isLivePoint) {
      nodeCount = currentKnownNodes;
      reachableCount = currentReachableNodes;
      height = currentHeight;
      hashrateHps = currentHashrate;
      countryCount = currentCountries;
      activePoolCount = totalPools;
      mintActive = true;
      activeMintCount = 1;
      activeSidechainCount = sidechains.length;
      sidechainActive = activeSidechainCount > 0;
      phaseLabel = 'Live Network';
    } else if (u < 0.2) {
      phaseLabel = 'Genesis & Solo CPU Launch';
    } else if (u < 0.5) {
      phaseLabel = 'Pool & Wallet Expansion';
    } else if (u < 0.78) {
      phaseLabel = 'SIP-0002 Federated eCash Launch';
    } else {
      phaseLabel = 'Mainnet Ecosystem Growth';
    }
  } else {
    // Projected future scale (0.72 -> 1.00)
    const f = (t - LIVE_TIMELINE_PROGRESS) / (1 - LIVE_TIMELINE_PROGRESS); // 0..1
    const scaleFactor = 1 + f * 4.5 + f * f * 2.5; // up to ~8x nodes
    nodeCount = Math.round(currentKnownNodes * scaleFactor);
    reachableCount = Math.round(currentReachableNodes * (1 + f * 5.5));
    height = Math.round(currentHeight + f * 105_120); // ~1 year of 5-min blocks
    hashrateHps = currentHashrate * (1 + f * 6.5);
    countryCount = Math.min(85, Math.round(currentCountries + f * 42));
    activePoolCount = totalPools;
    mintActive = true;
    const extraMints = PROJECTED_FUTURE_MINTS.filter((m) => t >= m.appearAtProgress).length;
    activeMintCount = 1 + extraMints;
    activeSidechainCount = sidechains.length;
    sidechainActive = activeSidechainCount > 0;
    phaseLabel =
      f < 0.45
        ? 'Projected Scale · Multi-Mint L2'
        : 'Projected Scale · Global PQ Mesh';
  }

  // Main L1 Blockchain sphere radius grows smoothly & logarithmically with node count
  // so 4 nodes -> ~2.65, 21..85 nodes -> ~4.2..4.8, 650+ nodes -> ~6.35
  const blockchainRadius = Math.max(
    2.55,
    Math.min(6.4, 2.0 + Math.log2(Math.max(4, nodeCount)) * 0.44)
  );

  // Visible node beacons rendered on the L1 sphere shell (capped cleanly for silky 60fps)
  const visibleNodeBeacons = Math.min(340, Math.max(4, nodeCount));

  return {
    progress: t,
    isLive: isLivePoint,
    isProjected,
    phaseLabel,
    nodeCount,
    reachableCount,
    countryCount,
    height,
    supplyXsl: height, // 1 XSL per block tail emission
    hashrateHps,
    activePoolCount,
    mintActive,
    activeMintCount,
    sidechainActive,
    activeSidechainCount,
    blockchainRadius,
    visibleNodeBeacons,
    timestamp
  };
}
