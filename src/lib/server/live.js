import { isElectrumEnabled } from './config.js';
import { createElectrumLiveClient } from './electrum.js';
import {
  getInfo,
  getMempool,
  invalidateChainCache,
  invalidateMempoolCache
} from './explorer.js';

const POLL_MS = 2_000;
const ELECTRUM_POLL_MS = 5_000;
const HEARTBEAT_MS = 15_000;

/** @type {Set<(event: string, data: unknown) => void>} */
const subscribers = new Set();

let pollTimer = null;
let heartbeatTimer = null;
let electrumWs = null;
let polling = false;
let pollQueued = false;

let lastInfo = null;
let lastMempoolSummary = null;
let lastHeight = null;
let lastTipHash = null;
let lastMempoolSig = null;
let lastMempoolTxids = new Set();
let lastOffline = false;

function broadcast(event, data) {
  for (const send of subscribers) {
    try {
      send(event, data);
    } catch {
      subscribers.delete(send);
    }
  }
}

function mempoolFingerprint(mempool) {
  const txs = Array.isArray(mempool?.txs) ? mempool.txs : [];
  const ids = txs.map((t) => String(t.txid ?? '')).sort();
  const dsproofs = Array.isArray(mempool?.dsproofs) ? mempool.dsproofs.length : 0;
  return {
    sig: `${mempool?.count ?? txs.length}:${mempool?.bytes ?? 0}:${dsproofs}:${ids.join(',')}`,
    txids: new Set(ids),
    summary: {
      count: Number(mempool?.count ?? txs.length),
      bytes: Number(mempool?.bytes ?? 0),
      totalFees: txs.reduce((sum, tx) => sum + (Number(tx.fee) || 0), 0),
      dsproofCount: dsproofs
    }
  };
}

function infoChanged(prev, next) {
  if (!prev || !next) return true;
  return (
    prev.height !== next.height ||
    prev.tip_hash !== next.tip_hash ||
    prev.mempool_len !== next.mempool_len ||
    prev.mempool_bytes !== next.mempool_bytes ||
    prev.dsproof_count !== next.dsproof_count ||
    prev.connected_peers !== next.connected_peers ||
    prev.utxo_count !== next.utxo_count ||
    prev.next_target_bits !== next.next_target_bits
  );
}

async function pollOnce() {
  if (subscribers.size === 0) return;
  if (polling) {
    pollQueued = true;
    return;
  }
  polling = true;
  pollQueued = false;
  try {
    const [infoResult, mempoolResult] = await Promise.allSettled([
      getInfo(),
      getMempool()
    ]);

    if (infoResult.status !== 'fulfilled') {
      if (!lastOffline) {
        lastOffline = true;
        broadcast('status', { offline: true, ts: Date.now() });
      }
      return;
    }

    const info = infoResult.value;
    const prevOffline = lastOffline;
    lastOffline = false;

    const height = Number(info?.height ?? 0);
    const tipHash = String(info?.tip_hash ?? info?.best_block_hash ?? '');
    const hadPrevious = lastHeight !== null;
    const blockChanged =
      hadPrevious &&
      (height !== lastHeight || (tipHash && lastTipHash && tipHash !== lastTipHash));

    let mempoolChanged = false;
    let addedTxids = [];
    let removedTxids = [];
    let mpSummary = lastMempoolSummary;

    if (mempoolResult.status === 'fulfilled') {
      const mp = mempoolResult.value;
      const fp = mempoolFingerprint(mp);
      mpSummary = fp.summary;
      if (lastMempoolSig !== null && fp.sig !== lastMempoolSig) {
        mempoolChanged = true;
        for (const id of fp.txids) {
          if (!lastMempoolTxids.has(id)) addedTxids.push(id);
        }
        for (const id of lastMempoolTxids) {
          if (!fp.txids.has(id)) removedTxids.push(id);
        }
      }
      lastMempoolSig = fp.sig;
      lastMempoolTxids = fp.txids;
      lastMempoolSummary = fp.summary;
    }

    const prevHeight = lastHeight;
    const prevInfo = lastInfo;
    lastHeight = height;
    lastTipHash = tipHash;
    lastInfo = info;

    if (prevOffline) {
      invalidateChainCache();
      broadcast('status', { offline: false, info, mempoolSummary: mpSummary, ts: Date.now() });
    }

    if (blockChanged) {
      invalidateChainCache();
      broadcast('block', {
        info,
        prevHeight,
        height,
        tipHash,
        mempoolSummary: mpSummary,
        ts: Date.now()
      });
    } else if (mempoolChanged) {
      invalidateMempoolCache();
      broadcast('mempool', {
        info,
        mempoolSummary: mpSummary,
        addedTxids: addedTxids.slice(0, 25),
        removedTxids: removedTxids.slice(0, 25),
        ts: Date.now()
      });
    } else if (infoChanged(prevInfo, info)) {
      broadcast('info', {
        info,
        mempoolSummary: mpSummary,
        ts: Date.now()
      });
    }
  } catch {
    // Keep poller resilient across transient errors.
  } finally {
    polling = false;
    if (pollQueued && subscribers.size > 0) {
      pollQueued = false;
      pollOnce();
    }
  }
}

function startTimers() {
  const intervalMs = isElectrumEnabled() ? ELECTRUM_POLL_MS : POLL_MS;
  if (!pollTimer) {
    pollTimer = setInterval(pollOnce, intervalMs);
    pollTimer.unref?.();
    // Kick off an immediate poll if we have no snapshot yet.
    if (!lastInfo) pollOnce();
  }
  if (!heartbeatTimer) {
    heartbeatTimer = setInterval(() => {
      broadcast('ping', { ts: Date.now() });
    }, HEARTBEAT_MS);
    heartbeatTimer.unref?.();
  }
  if (isElectrumEnabled() && !electrumWs) {
    electrumWs = createElectrumLiveClient({
      onTip(header) {
        const nextHeight = Number(header?.height);
        const nextHash = String(header?.hash ?? '');
        if (
          lastHeight === null ||
          nextHeight !== lastHeight ||
          (nextHash && nextHash !== lastTipHash)
        ) {
          invalidateChainCache();
          pollOnce();
        }
      },
      onDsProof(proof) {
        invalidateMempoolCache();
        broadcast('dsproof', { proof, ts: Date.now() });
        pollOnce();
      }
    });
  }
}

function stopTimersIfIdle() {
  if (subscribers.size > 0) return;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (electrumWs) {
    electrumWs.stop();
    electrumWs = null;
  }
}

/**
 * Subscribe a listener to live chain & mempool events.
 * Returns an unsubscribe function.
 */
export function subscribeLive(send) {
  subscribers.add(send);
  startTimers();

  if (lastInfo) {
    try {
      send('init', {
        info: lastInfo,
        mempoolSummary: lastMempoolSummary,
        offline: lastOffline,
        ts: Date.now()
      });
    } catch {
      subscribers.delete(send);
    }
  }

  return () => {
    subscribers.delete(send);
    stopTimersIfIdle();
  };
}
