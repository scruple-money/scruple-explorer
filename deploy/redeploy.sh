#!/usr/bin/env bash
# Redeploy the testnet explorer to CT 300 on the Proxmox host.
# The explorer is built with a /testnet base path; do not deploy without it.
set -euo pipefail

HOST="${PROXMOX_HOST:-root@192.168.0.100}"
CTID="${CTID:-300}"
REMOTE_TAR=/tmp/scruple-explorer-build.tar.gz

cd "$(dirname "$0")/.."

SCRUPLE_BASE_PATH=/testnet npm run build
tar czf "$REMOTE_TAR" -C build .
scp "$REMOTE_TAR" "$HOST:$REMOTE_TAR"

ssh "$HOST" "pct push $CTID $REMOTE_TAR $REMOTE_TAR && pct exec $CTID -- sh -c 'rm -rf /opt/scruple-explorer/* && tar xzf $REMOTE_TAR -C /opt/scruple-explorer && rm $REMOTE_TAR && systemctl restart scruple-explorer'"

rm -f "$REMOTE_TAR"
echo "Deployed to CT $CTID; https://explorer.scruple.money/testnet"
