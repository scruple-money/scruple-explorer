# Deploying the Scruple explorer

The explorer runs in the node container and reads each node's localhost RPC and
cookie. It is exposed only through a Cloudflare Tunnel at
`https://explorer.scruple.money`: the site root serves **mainnet**, and
`/testnet` serves the testnet explorer.

## Current deployment

| Item | Value |
| --- | --- |
| Proxmox host | `192.168.0.100` (root over SSH) |
| Container | CT 300 `scruple-tn1`, Debian 12, `192.168.0.101`, 2 cores / 2 GB |
| Testnet node | `scruple-testnet.service` (RPC `127.0.0.1:28332`, testnet) |
| Mainnet node | `scruple-mainnet.service` (RPC `127.0.0.1:18332`, mainnet, `--txindex`, unpruned) |
| Testnet explorer | `/opt/scruple-explorer` (SvelteKit adapter-node, base `/testnet`), `127.0.0.1:3000` |
| Mainnet explorer | `/opt/scruple-explorer-mainnet` (SvelteKit adapter-node, base `/`), `127.0.0.1:3001` |
| Explorer services | `scruple-explorer.service`, `scruple-explorer-mainnet.service` |
| Mainnet Electrum indexer | `/opt/scruple-electrum`, `127.0.0.1:50001`, index `/var/lib/scruple-electrum` |
| Testnet Electrum indexer | `127.0.0.1:50002`, index `/var/lib/scruple-electrum-testnet` |
| Electrum services | `scruple-electrum.service`, `scruple-electrum-testnet.service` |
| nginx | `127.0.0.1:8080`, proxies `/` to `:3001` and `/testnet` to `:3000` |
| Tunnel | `scruple-explorer` (`1e9c4363-6c4e-4f6f-9a1c-0a987e0e75bd`) |
| Tunnel token | `/etc/cloudflared/token` (root, 0600) inside CT 300 |
| Public host | `explorer.scruple.money` (CNAME → tunnel, proxied) |
| Runtime config | `/etc/scruple-explorer/explorer.env` and `/etc/scruple-explorer/mainnet.env` (root, 0600) |

The mainnet explorer is built with `SCRUPLE_BASE_PATH=` (empty, root) and
`paths.relative: false`, so it serves absolute `/...` URLs at the site root. The
testnet explorer is built with `SCRUPLE_BASE_PATH=/testnet`. Internal links,
forms, fetches, and search redirects all pass through `src/lib/paths.js` so they
respect the configured base path.

The explorer env files point at the local `scruple-electrum` indexers:

```dotenv
SCRUPLE_ELECTRUM_URL=http://127.0.0.1:50001   # mainnet.env
SCRUPLE_ELECTRUM_URL=http://127.0.0.1:50002   # explorer.env (testnet)
```

Each indexer connects to the matching node over loopback and keeps its own
`redb` index. The explorer keeps the node RPC/cookie settings for full block
bodies, mempool transaction lists, and analytics peer telemetry; tip, headers,
address balance/UTXO/history, transaction lookups with SPV proofs, fee
estimates, DSProofs, and live push updates come from Electrum.

The mainnet node peers with the public seed at `18.216.208.29:18333` and keeps a
persistent txid index (`--txindex`) for explorer transaction lookups. It is not
pruned, so the 8 GB container disk should be monitored as the chain grows
(~288 MB/day at 1 MB blocks and 5-minute intervals).

## Redeploy

```bash
bash deploy/redeploy-mainnet.sh   # mainnet explorer at /
bash deploy/redeploy.sh           # testnet explorer at /testnet
```

Override `PROXMOX_HOST` or `CTID` if the target changes.

## Operations

```bash
# From the Proxmox host
pct exec 300 -- systemctl status scruple-explorer scruple-explorer-mainnet scruple-mainnet scruple-testnet scruple-electrum scruple-electrum-testnet nginx cloudflared
pct exec 300 -- journalctl -u scruple-mainnet -f
pct exec 300 -- journalctl -u scruple-electrum -f
pct exec 300 -- journalctl -u scruple-explorer-mainnet -f
pct exec 300 -- /usr/local/bin/scruple info --data-dir /var/lib/scruple/mainnet --rpc 127.0.0.1:18332
pct exec 300 -- curl -s http://127.0.0.1:50001/health
pct exec 300 -- curl -s http://127.0.0.1:50002/health
pct exec 300 -- curl -s http://127.0.0.1:3001/api/info
pct exec 300 -- curl -s http://127.0.0.1:3000/testnet/api/info
```

Tunnel ingress is remotely managed via the Cloudflare API, so there is no local
`config.yml`. Both nodes keep RPC bound to localhost and it is never public.
