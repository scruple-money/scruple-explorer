import { browser } from '$app/environment';
import { untrack } from 'svelte';
import { withBase } from '$lib/paths.js';

const CHANNEL_NAME = 'scruple-explorer-live';
const LEADER_LOCK_NAME = 'scruple-explorer-sse-leader';

class LiveStore {
  info = $state.raw(null);
  offline = $state(false);
  status = $state('connecting'); // 'connecting' | 'live' | 'reconnecting' | 'offline'
  blockSeq = $state(0);
  mempoolSeq = $state(0);
  lastEventAt = $state(Date.now());
  flashBlock = $state.raw(null);
  recentTxids = $state.raw([]);
  now = $state(Date.now());

  #es = null;
  #bc = null;
  #clockTimer = null;
  #fallbackTimer = null;
  #flashTimer = null;
  #txFlashTimer = null;
  #leaderAbort = null;
  #releaseLock = null;
  #isLeader = false;
  #started = false;
  #lastHeight = null;
  #lastMempoolLen = null;
  #lastErrorAt = 0;

  /** Seed initial SSR info before SSE connects (does not overwrite newer live data). */
  seed(info, offline = false) {
    untrack(() => {
      if (info) {
        const current = this.info;
        const nextHeight = Number(info.height ?? -1);
        const curHeight = current ? Number(current.height ?? -1) : -1;
        if (
          !current ||
          nextHeight > curHeight ||
          (nextHeight === curHeight && info.tip_hash && info.tip_hash !== current.tip_hash)
        ) {
          this.info = info;
          if (info.height !== undefined) {
            this.#lastHeight = Number(info.height);
          }
          if (info.mempool_len !== undefined) {
            this.#lastMempoolLen = Number(info.mempool_len);
          }
        }
      }
      if (!this.#started) {
        this.offline = Boolean(offline);
        if (offline) this.status = 'offline';
      }
    });
  }

  /** Apply an info snapshot fetched directly by any page so Header/Footer stay in sync. */
  syncInfo(info) {
    if (!info) return;
    untrack(() => {
      const prevHeight = this.#lastHeight;
      const nextHeight = Number(info.height ?? 0);
      this.info = info;
      this.offline = false;
      this.lastEventAt = Date.now();
      this.#lastHeight = nextHeight;
      if (info.mempool_len !== undefined) {
        this.#lastMempoolLen = Number(info.mempool_len);
      }
      if (prevHeight !== null && nextHeight > prevHeight) {
        this.#triggerBlockFlash(nextHeight);
      }
    });
  }

  #triggerBlockFlash(height) {
    this.flashBlock = { height, ts: Date.now() };
    if (this.#flashTimer) clearTimeout(this.#flashTimer);
    this.#flashTimer = setTimeout(() => {
      this.flashBlock = null;
    }, 5_500);
  }

  #triggerTxFlash(txids) {
    if (!Array.isArray(txids) || txids.length === 0) return;
    this.recentTxids = [...new Set([...txids, ...this.recentTxids])].slice(0, 30);
    if (this.#txFlashTimer) clearTimeout(this.#txFlashTimer);
    this.#txFlashTimer = setTimeout(() => {
      this.recentTxids = [];
    }, 6_000);
  }

  #applyServerInfo(info, { detectChanges = true } = {}) {
    if (!info) return;
    const nextHeight = Number(info.height ?? 0);
    const nextMempool = Number(info.mempool_len ?? 0);
    const prevHeight = this.#lastHeight;
    const prevMempool = this.#lastMempoolLen;

    this.info = info;
    this.offline = false;
    this.status = 'live';
    this.lastEventAt = Date.now();
    this.#lastHeight = nextHeight;
    this.#lastMempoolLen = nextMempool;

    if (detectChanges && prevHeight !== null && nextHeight !== prevHeight) {
      this.blockSeq += 1;
      if (nextHeight > prevHeight) this.#triggerBlockFlash(nextHeight);
    } else if (detectChanges && prevMempool !== null && nextMempool !== prevMempool) {
      this.mempoolSeq += 1;
    }
  }

  #relay(type, payload) {
    if (!this.#bc) return;
    try {
      this.#bc.postMessage({ type, payload });
    } catch {
      // Ignore closed channel errors.
    }
  }

  #handleStreamEvent(type, payload, { relay = false } = {}) {
    if (relay) this.#relay(type, payload);

    if (type === 'init') {
      if (payload?.offline) {
        this.offline = true;
        this.status = 'offline';
        this.lastEventAt = Date.now();
      } else if (payload?.info) {
        this.#applyServerInfo(payload.info, { detectChanges: true });
      }
      return;
    }

    if (type === 'block') {
      if (payload?.info) {
        this.info = payload.info;
        this.#lastHeight = Number(payload.height ?? payload.info.height ?? 0);
        if (payload.info.mempool_len !== undefined) {
          this.#lastMempoolLen = Number(payload.info.mempool_len);
        }
      }
      this.offline = false;
      this.status = 'live';
      this.lastEventAt = Date.now();
      this.blockSeq += 1;
      if (payload?.height !== undefined) {
        this.#triggerBlockFlash(Number(payload.height));
      }
      return;
    }

    if (type === 'mempool') {
      if (payload?.info) {
        this.info = payload.info;
        if (payload.info.mempool_len !== undefined) {
          this.#lastMempoolLen = Number(payload.info.mempool_len);
        }
      }
      this.offline = false;
      this.status = 'live';
      this.lastEventAt = Date.now();
      this.mempoolSeq += 1;
      if (payload?.addedTxids?.length) {
        this.#triggerTxFlash(payload.addedTxids);
      }
      return;
    }

    if (type === 'info') {
      if (payload?.info) {
        this.#applyServerInfo(payload.info, { detectChanges: false });
      }
      return;
    }

    if (type === 'status') {
      if (payload?.offline) {
        this.offline = true;
        this.status = 'offline';
        this.lastEventAt = Date.now();
      } else {
        this.offline = false;
        this.status = 'live';
        if (payload?.info) {
          this.#applyServerInfo(payload.info, { detectChanges: true });
        } else {
          this.lastEventAt = Date.now();
        }
        this.blockSeq += 1;
      }
      return;
    }

    if (type === 'heartbeat') {
      this.lastEventAt = Date.now();
      if (!this.offline && this.status !== 'live') {
        this.status = 'live';
      }
    }
  }

  async #pollFallback() {
    if (!browser || document.visibilityState !== 'visible') return;
    try {
      const res = await fetch(withBase('/api/info'), {
        headers: { accept: 'application/json' },
        cache: 'no-store'
      });
      if (!res.ok) {
        this.offline = true;
        this.status = 'offline';
        return;
      }
      const info = await res.json();
      this.#applyServerInfo(info, { detectChanges: true });
    } catch {
      if (Date.now() - this.#lastErrorAt > 8_000) {
        this.status = 'reconnecting';
      }
    }
  }

  #disconnectStream() {
    if (this.#es) {
      this.#es.close();
      this.#es = null;
    }
  }

  #connectStream() {
    if (!browser || typeof EventSource === 'undefined') return;
    if (document.visibilityState !== 'visible') return;
    this.#disconnectStream();

    const es = new EventSource(withBase('/api/stream'));
    this.#es = es;

    es.onopen = () => {
      if (this.#es !== es) return;
      if (!this.offline) this.status = 'live';
      this.lastEventAt = Date.now();
      this.#relay('heartbeat', { ts: Date.now() });
    };

    for (const eventName of ['init', 'block', 'mempool', 'info', 'status']) {
      es.addEventListener(eventName, (ev) => {
        if (this.#es !== es) return;
        try {
          const payload = JSON.parse(ev.data);
          this.#handleStreamEvent(eventName, payload, { relay: true });
        } catch {
          // Ignore malformed payloads.
        }
      });
    }

    es.onerror = () => {
      if (this.#es !== es) return;
      this.#lastErrorAt = Date.now();
      this.status = 'reconnecting';
    };
  }

  #releaseLeadership() {
    this.#isLeader = false;
    if (this.#leaderAbort) {
      try {
        this.#leaderAbort.abort();
      } catch {
        // Ignore.
      }
      this.#leaderAbort = null;
    }
    if (this.#releaseLock) {
      const release = this.#releaseLock;
      this.#releaseLock = null;
      release();
    }
    this.#disconnectStream();
  }

  /**
   * Ensure at most ONE visible tab across the entire origin holds an HTTP/1.1 `/api/stream`
   * EventSource connection at any time (preventing the browser's 6-connection-per-origin limit
   * from stalling navigation when multiple tabs are open).
   */
  #activateTransport() {
    if (!browser || !this.#started) return;
    if (document.visibilityState !== 'visible') {
      this.#releaseLeadership();
      return;
    }

    const canCoordinate =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.locks?.request) &&
      typeof BroadcastChannel !== 'undefined';

    if (!canCoordinate) {
      if (!this.#es || this.#es.readyState === EventSource.CLOSED) {
        this.#connectStream();
      }
      return;
    }

    if (this.#isLeader || this.#leaderAbort) {
      if (this.#isLeader && (!this.#es || this.#es.readyState === EventSource.CLOSED)) {
        this.#connectStream();
      }
      return;
    }

    // Ask any existing leader tab for its current snapshot while we wait in the lock queue.
    this.#relay('request-snapshot', { ts: Date.now() });

    const abortController = new AbortController();
    this.#leaderAbort = abortController;

    navigator.locks
      .request(
        LEADER_LOCK_NAME,
        { signal: abortController.signal },
        () =>
          new Promise((resolve) => {
            if (
              !this.#started ||
              document.visibilityState !== 'visible' ||
              this.#leaderAbort !== abortController
            ) {
              resolve();
              return;
            }
            this.#releaseLock = resolve;
            this.#isLeader = true;
            this.#connectStream();
          })
      )
      .catch(() => {
        // AbortError when tab hides or unloads before acquiring the lock.
      })
      .finally(() => {
        if (this.#leaderAbort === abortController) {
          this.#leaderAbort = null;
        }
        this.#isLeader = false;
        this.#releaseLock = null;
        this.#disconnectStream();
      });
  }

  start() {
    if (!browser || this.#started) return () => {};
    this.#started = true;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel(CHANNEL_NAME);
        this.#bc = bc;
        bc.onmessage = (ev) => {
          const msg = ev?.data;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'request-snapshot') {
            if (this.#isLeader) {
              this.#relay('init', {
                info: untrack(() => this.info),
                offline: untrack(() => this.offline),
                ts: Date.now()
              });
            }
            return;
          }
          this.#handleStreamEvent(msg.type, msg.payload, { relay: false });
        };
      } catch {
        this.#bc = null;
      }
    }

    this.#activateTransport();

    this.#clockTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        this.now = Date.now();
        if (this.#isLeader && this.#es?.readyState === EventSource.OPEN) {
          // Keep sibling tabs' lastEventAt fresh every 10s so they don't run fallback polls.
          if (Date.now() - this.lastEventAt > 10_000) {
            this.lastEventAt = Date.now();
            this.#relay('heartbeat', { ts: this.lastEventAt });
          }
        }
      }
    }, 1_000);

    // Light safety fallback if SSE is degraded or unsupported.
    this.#fallbackTimer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const staleMs = Date.now() - this.lastEventAt;
      const leaderHealthy = this.#isLeader && this.#es?.readyState === EventSource.OPEN;
      if (!leaderHealthy && staleMs > 25_000) {
        this.#pollFallback();
      }
    }, 8_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        this.now = Date.now();
        this.#activateTransport();
        if (Date.now() - this.lastEventAt > 10_000) {
          this.#pollFallback();
        }
      } else {
        // Release the SSE socket immediately when hidden so background tabs never consume
        // HTTP/1.1 connection slots.
        this.#releaseLeadership();
      }
    };

    const onUnload = () => {
      this.#releaseLeadership();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);

    return () => {
      this.#started = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
      this.#releaseLeadership();
      if (this.#bc) {
        try {
          this.#bc.close();
        } catch {
          // Ignore.
        }
        this.#bc = null;
      }
      if (this.#clockTimer) {
        clearInterval(this.#clockTimer);
        this.#clockTimer = null;
      }
      if (this.#fallbackTimer) {
        clearInterval(this.#fallbackTimer);
        this.#fallbackTimer = null;
      }
      if (this.#flashTimer) {
        clearTimeout(this.#flashTimer);
        this.#flashTimer = null;
      }
      if (this.#txFlashTimer) {
        clearTimeout(this.#txFlashTimer);
        this.#txFlashTimer = null;
      }
    };
  }
}

export const live = new LiveStore();
