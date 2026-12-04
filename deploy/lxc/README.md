# Deploying the testnet explorer

The explorer runs in the existing testnet node container and reads that node's
localhost RPC and cookie. It is exposed only through a Cloudflare Tunnel at
`https://explorer.scruple.money/testnet`.

## Current deployment

| Item | Value |
| --- | --- |
| Proxmox host | `192.168.0.100` (root over SSH) |
| Container | CT 300 `scruple-tn1`, Debian 12, `192.168.0.101`, 2 cores / 2 GB |
| Node service | `scruple-testnet.service` (RPC `127.0.0.1:28332`, testnet) |
| Explorer root | `/opt/scruple-explorer` (SvelteKit adapter-node, base `/testnet`) |
| Explorer service | `scruple-explorer.service`, Node on `127.0.0.1:3000` |
| nginx | `127.0.0.1:8080`, proxies `/testnet` to the Node process |
| Tunnel | `scruple-explorer` (`1e9c4363-6c4e-4f6f-9a1c-0a987e0e75bd`) |
| Tunnel token | `/etc/cloudflared/token` (root, 0600) inside CT 300 |
| Public host | `explorer.scruple.money` (CNAME → tunnel, proxied) |
| Runtime config | `/etc/scruple-explorer/explorer.env` (root, 0600) |

The explorer is built with `SCRUPLE_BASE_PATH=/testnet` and
`paths.relative: false`, so it serves absolute `/testnet/...` URLs and works at
the requested URL without a trailing-slash redirect. Internal links, forms,
fetches, and search redirects all pass through `src/lib/paths.js` so they respect
the configured base path.

## Redeploy

```bash
bash deploy/redeploy.sh
```

Override `PROXMOX_HOST` or `CTID` if the target changes.

## Operations

```bash
# From the Proxmox host
pct exec 300 -- systemctl status scruple-explorer nginx cloudflared
pct exec 300 -- journalctl -u scruple-explorer -f
pct exec 300 -- curl -s http://127.0.0.1:3000/testnet/api/info
```

Tunnel ingress is remotely managed via the Cloudflare API, so there is no local
`config.yml`. The node's RPC stays bound to localhost and is never public.
