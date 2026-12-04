#!/usr/bin/env bash
# Redeploy the mainnet explorer to CT 300 on the Proxmox host.
# It is served at the site root; the testnet explorer stays at /testnet.
set -euo pipefail

HOST="${PROXMOX_HOST:-root@192.168.0.100}"
CTID="${CTID:-300}"
REMOTE_TAR=/tmp/scruple-explorer-mainnet-build.tar.gz

cd "$(dirname "$0")/.."

SCRUPLE_BASE_PATH= npm run build
tar czf "$REMOTE_TAR" -C build .
scp "$REMOTE_TAR" "$HOST:$REMOTE_TAR"

ssh "$HOST" "pct push $CTID $REMOTE_TAR $REMOTE_TAR && pct exec $CTID -- sh -c 'rm -rf /opt/scruple-explorer-mainnet/* && tar xzf $REMOTE_TAR -C /opt/scruple-explorer-mainnet && rm $REMOTE_TAR && chown -R 1000:1000 /opt/scruple-explorer-mainnet && systemctl restart scruple-explorer-mainnet'"

rm -f "$REMOTE_TAR"
echo "Deployed to CT $CTID; https://explorer.scruple.money (mainnet) and /testnet"
