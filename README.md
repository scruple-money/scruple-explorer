# scruple-explorer

A self-hosted block explorer for the **Scruple (`XSL` / `℈`)** post-quantum UTXO node, built with **SvelteKit + Svelte 5**. It reads the node's cookie-authenticated JSON-RPC through a server-side proxy, so the RPC cookie never reaches the browser. It can also use a local [`scruple-electrum`](https://github.com/scruple-money/scruple-electrum) indexer for instant address lookups, SPV transaction proofs, fee estimates, and live updates.

Live at <https://explorer.scruple.money> (mainnet; the testnet explorer remains at `/testnet`). The project website is <https://scruple.money> and the documentation is at <https://docs.scruple.money>.

The UI is modelled closely on **mempool.space**: a near-black theme with cyan links, boxed data panels, fee-rate colour coding, and an isometric 3D block-chain view. It is constrained to data available from the Scruple node RPC, so pool names, fee deltas, RBF, and Lightning panels are omitted. The explorer includes live chain stats, latest blocks, block and transaction detail, address balance/history, a mempool view with fee guidance, and identifier search.

## What it does

- **Live chain visualization** — mempool.space-style 3D cubes: projected pending blocks on the left and confirmed blocks on the right, coloured by fee rate, each showing transaction count, size in MB, and fee rate. Click any cube to inspect its transactions.
- **Live dashboard** — a mempool.space-style card layout with transaction-fee percentiles, recent blocks, mempool contents, network/difficulty data, and block intervals.
- **Blocks** — paginated block window with size bars, full block detail, decoded transactions, coinbase, fees, raw block hex.
- **Transactions** — confirmed and mempool transactions, an inputs→outputs flow diagram, decoded inputs/outputs, fees, fee rate, confirmations, raw tx hex.
- **Addresses** — balance box, mature/immature balance, UTXOs, and transaction history for Bech32m (`xsl1…`/`txsl1…`/`dxsl1…`) and legacy `xsl1:`/`xsl2:` addresses.
- **Mempool** — pending transactions, fee distribution, and percentile-based fee estimates from the local mempool.
- **Analytics** — explorer-only network activity and health charts: transactions/sec, hashrate & difficulty, mining fee rates & fee revenue, block size/fullness, block intervals, mining & pool analytics (solo vs. pool block share, miner treasuries, Nakamoto coefficient, coinbase HODL rate, and deciphered pool payout transactions), address rich list (ranked balances, supply shares, and UTXO counts), active node counts over time, and an interactive node geography map (via passive read-only P2P discovery and cached IP geolocation, with zero changes to the node software).
- **Search** — resolves block heights, block hashes, txids, and Bech32m or legacy `xsl1:`/`xsl2:` addresses.
- **JSON API** — server-side endpoints for dashboards, blocks, transactions, addresses, mempool, and search.

## Requirements

- A running Scruple node with local JSON-RPC (for example `--rpc 127.0.0.1:18332`).
- The node's `<data-dir>/.cookie` file, readable by the explorer process.
- For fast confirmed-transaction lookups, start the node with `--txindex`.
- For decoded block transactions, use a current node build that supports `get_block` with `verbose: true`. Older builds fall back to transaction IDs only.
- An unpruned node for complete block bodies and address history.
- Optional: a local `scruple-electrum` indexer for fast address balance/UTXO/history, SPV Merkle proofs, fee estimates, DSProofs, and live push updates. Keep it bound to localhost.

The explorer never signs transactions and never holds keys.

## Quick start

```bash
cp .env.example .env
# edit .env: SCRUPLE_RPC_URL and SCRUPLE_COOKIE_FILE
npm install
npm run dev
```

Start a node suitable for an explorer:

```bash
scruple node \
  --network mainnet \
  --data-dir ./mainnet-data \
  --rpc 127.0.0.1:18332 \
  --txindex
```

Then point `.env` at the node:

```dotenv
SCRUPLE_RPC_URL=http://127.0.0.1:18332
SCRUPLE_COOKIE_FILE=../scruple/mainnet-data/.cookie
```

### Production

```bash
npm run build
PORT=3000 ORIGIN=https://explorer.example.com node build/index.js
```

The adapter-node server is a normal Node process. Put it behind a reverse proxy that terminates TLS. Keep the node's RPC bound to localhost and do not expose port `18332` publicly.

## Configuration

| Variable | Required | Description |
| --- | --- | --- |
| `SCRUPLE_ELECTRUM_URL` | No | Local `scruple-electrum` JSON-RPC endpoint, for example `http://127.0.0.1:50001`. When set, tip/headers, address lookups, transactions with SPV proofs, fee estimates, DSProofs, and live updates are served by Electrum. |
| `SCRUPLE_ELECTRUM_TIMEOUT_MS` | No | Electrum request timeout in milliseconds. Defaults to `SCRUPLE_RPC_TIMEOUT_MS`. |
| `SCRUPLE_RPC_URL` | No | Node JSON-RPC URL. Defaults to `http://127.0.0.1:18332`. |
| `SCRUPLE_COOKIE_FILE` | One of the cookie options | Path to the node's `.cookie` file. Relative paths resolve from the explorer's working directory. |
| `SCRUPLE_COOKIE` | One of the cookie options | The 64-hex cookie value directly. |
| `SCRUPLE_DATA_DIR` | One of the cookie options | Node data directory; the explorer reads `<SCRUPLE_DATA_DIR>/.cookie`. |
| `SCRUPLE_RPC_TIMEOUT_MS` | No | RPC request timeout in milliseconds. Defaults to `15000`. |
| `SCRUPLE_ANALYTICS_DIR` | No | Directory for persisted analytics caches (block fee summaries, node snapshots, GeoIP cache). Defaults to a writable user/temp cache dir. |
| `SCRUPLE_CRAWL_ENABLED` | No | Enable passive read-only P2P crawling for network node count and geography (`1`/`0`). Defaults to `1`. |
| `SCRUPLE_CRAWL_INTERVAL_MS` | No | Minimum interval between P2P crawls and snapshots in milliseconds. Defaults to `300000` (5 minutes). |
| `SCRUPLE_GEO_ENABLED` | No | Enable IP geolocation lookups for public peer IPs (`1`/`0`). Defaults to `1`. |
| `PORT` | Production | Port for the adapter-node server. |
| `ORIGIN` | Production | Public origin used by SvelteKit for form actions and redirects. |

`SCRUPLE_COOKIE` takes precedence over `SCRUPLE_COOKIE_FILE`, which takes precedence over `SCRUPLE_DATA_DIR`.

With `SCRUPLE_ELECTRUM_URL` set, keep the node RPC/cookie configured as well for
full block bodies, mempool transaction lists, and analytics peer telemetry
(hybrid mode). Omit `SCRUPLE_RPC_URL` and the cookie to run Electrum-only; block
pages then show header-only views and mempool transaction lists are unavailable.

## Security model

- All node RPC calls happen in `src/lib/server/`. The browser only talks to the explorer's own pages and `/api/*` endpoints.
- The node cookie is read from the environment or file on every request and sent in the `X-Scruple-Cookie` header.
- The cookie is never included in page data, API responses, HTML, or client bundles.
- Set `X-Frame-Options`, `X-Content-Type-Options`, and `Referrer-Policy` headers are applied by `src/hooks.server.js`.
- Address history and fee estimates come from the local node or the local Electrum index; they are not a global indexer.
- The Electrum endpoint is local and read-only. Keep it bound to loopback; the browser never talks to it directly.

## Node RPC methods used

- `info`
- `peers`
- `get_headers`
- `get_block` (with `verbose: true` where supported)
- `get_tx`
- `mempool`
- `address_history`
- `utxos`

The explorer includes graceful fallbacks for older nodes:

- `get_headers` unavailable → individual `get_block` calls.
- `get_tx` unavailable or no `--txindex` → recent block scan or mempool summary.
- `verbose: true` unavailable → transaction IDs only for block pages.

For the best experience, run a current node build with `--txindex` and without pruning.

### Electrum methods used

When `SCRUPLE_ELECTRUM_URL` is set:

- `server.features`
- `blockchain.block.header` / `blockchain.block.headers`
- `blockchain.address.get_balance` / `listunspent` / `get_history` / `get_mempool`
- `blockchain.transaction.get` / `get_merkle`
- `mempool.get_fee_histogram`
- `blockchain.estimatefee`
- `blockchain.dsproof.list`

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Live dashboard |
| `/blocks` | Paginated block list |
| `/block/<height-or-hash>` | Block detail |
| `/tx/<txid>` | Transaction detail |
| `/address/<xsl1-or-xsl2>` | Address balance, UTXOs, history |
| `/mempool` | Pending transactions and fee distribution |
| `/analytics` | Network activity, mining, and node geography charts |
| `/search?q=` | Identifier resolution |
| `/about` | Setup, configuration, API, limitations |

## JSON API

| Endpoint | Returns |
| --- | --- |
| `GET /api/info` | Node chain, mempool, peer, and txindex status |
| `GET /api/dashboard` | Aggregated stats, latest blocks, mempool, fee guidance |
| `GET /api/blocks?before=&after=&count=` | Paginated header window |
| `GET /api/block/<height-or-hash>` | Decoded block and transactions |
| `GET /api/tx/<txid>` | Decoded transaction or mempool summary |
| `GET /api/address/<address>` | Balance, UTXOs, and history |
| `GET /api/mempool` | Pending transaction summaries |
| `GET /api/analytics?range=24h\|7d\|30d\|all` | Chain TPS, hashrate, difficulty, fees, block utilization, and node telemetry |
| `GET /api/analytics/nodes` | Discovered P2P nodes, reachability, geographic distribution, and node history |
| `GET /api/search?q=` | Resolved route for a query |

API errors return `{ "error": "...", "code": "..." }` with an appropriate HTTP status.

## Units

- Ticker: `XSL`, symbol `℈`.
- Base unit: `grains`; `1 XSL = 100,000,000 grains`.
- Block subsidy: `1 XSL` per block, fixed tail emission, no halvings or premine.
- Target block time: 300 seconds.
- Relay floor: 1 grain per byte.
- Fee rates are shown in grains per byte. Fee estimates are percentiles of the local mempool, not a node-provided estimator.

## Verification

```bash
npm run verify:units   # formatting and consensus math assertions
npm run verify:build   # production build
npm run check          # svelte-check
npm run verify         # end-to-end page/API checks against the configured node
```

`npm run verify` starts the built adapter-node server on a free local port, exercises the pages and JSON API, checks search redirects, and confirms the RPC cookie is absent from rendered HTML. It requires a reachable node configured in `.env` or the environment.

## Project layout

```
src/
  app.css                    dark ledger design tokens
  lib/
    format.js                XSL/grains, target/work, hashrate, fee math
    server/
      config.js              env + cookie loading
      rpc.js                 cookie-authenticated node RPC
      explorer.js            explorer service layer + fallbacks
    components/              header, footer, tables, charts, hash/amount UI
  routes/
    +page.*                  dashboard
    blocks/                  block list
    block/[id]/              block detail
    tx/[id]/                 transaction detail
    address/[address]/       address detail
    mempool/                 mempool
    search/                  search resolution
    about/                   setup and API docs
    api/                     JSON API endpoints
scripts/                     verification scripts
```

## Notes and limitations

- Address history is replayed by the node on demand and is not a persistent per-address index; large chains may be slow.
- Pruned nodes may omit historical block bodies and address history.
- The explorer is read-only. It can use a local `scruple-electrum` index as an optional backend; without it, it reads the node RPC directly.
- Scruple is experimental software. This explorer is a read-only view of a node.
