import { browser } from '$app/environment';
import { withBase } from '$lib/paths.js';

class LiveStore {
  info = $state(null);
  offline = $state(false);
  status = $state('connecting'); // 'connecting' | 'live' | 'reconnecting' | 'offline'
  blockSeq = $state(0);
  mempoolSeq = $state(0);
  lastEventAt = $state(Date.now());
  flashBlock = $state(null);
  recentTxids = $state([]);
  now = $state(Date.now());

  #es = null;
  #clockTimer = null;
  #fallbackTimer = null;
  #flashTimer = null;
  #txFlashTimer = null;
  #started = false;
  #lastHeight = null;
  #lastMempoolLen = null;
  #lastErrorAt = 0;

  /** Seed initial SSR info before SSE connects (does not overwrite newer live data). */
  seed(info, offline = false) {
    if (info && (!this.info || Number(info.height ?? -1) >= Number(this.info.height ?? -1))) {
      this.info = info;
      if (this.#lastHeight === null && info.height !== undefined) {
        this.#lastHeight = Number(info.height);
      }
      if (this.#lastMempoolLen === null && info.mempool_len !== undefined) {
        this.#lastMempoolLen = Number(info.mempool_len);
      }
    }
    if (!this.#started) {
      this.offline = Boolean(offline);
      if (offline) this.status = 'offline';
    }
  }

  /** Apply an info snapshot fetched directly by any page so Header/Footer stay in sync. */
  syncInfo(info) {
    if (!info) return;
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

  #connectStream() {
    if (!browser || typeof EventSource === 'undefined') return;
    if (this.#es) {
      this.#es.close();
      this.#es = null;
    }

    const es = new EventSource(withBase('/api/stream'));
    this.#es = es;

    es.onopen = () => {
      if (!this.offline) this.status = 'live';
      this.lastEventAt = Date.now();
    };

    es.addEventListener('init', (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        if (payload.offline) {
          this.offline = true;
          this.status = 'offline';
        } else if (payload.info) {
          this.#applyServerInfo(payload.info, { detectChanges: true });
        }
      } catch {
        // Ignore malformed payloads.
      }
    });

    es.addEventListener('block', (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        if (payload.info) {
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
        if (payload.height !== undefined) {
          this.#triggerBlockFlash(Number(payload.height));
        }
      } catch {
        // Ignore malformed payloads.
      }
    });

    es.addEventListener('mempool', (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        if (payload.info) {
          this.info = payload.info;
          if (payload.info.mempool_len !== undefined) {
            this.#lastMempoolLen = Number(payload.info.mempool_len);
          }
        }
        this.offline = false;
        this.status = 'live';
        this.lastEventAt = Date.now();
        this.mempoolSeq += 1;
        if (payload.addedTxids?.length) {
          this.#triggerTxFlash(payload.addedTxids);
        }
      } catch {
        // Ignore malformed payloads.
      }
    });

    es.addEventListener('info', (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        if (payload.info) {
          this.#applyServerInfo(payload.info, { detectChanges: false });
        }
      } catch {
        // Ignore malformed payloads.
      }
    });

    es.addEventListener('status', (ev) => {
      try {
        const payload = JSON.parse(ev.data);
        if (payload.offline) {
          this.offline = true;
          this.status = 'offline';
        } else {
          this.offline = false;
          this.status = 'live';
          if (payload.info) {
            this.#applyServerInfo(payload.info, { detectChanges: true });
          }
          this.blockSeq += 1;
        }
      } catch {
        // Ignore malformed payloads.
      }
    });

    es.onerror = () => {
      this.#lastErrorAt = Date.now();
      if (es.readyState === EventSource.CLOSED) {
        this.status = 'reconnecting';
      } else {
        this.status = 'reconnecting';
      }
    };
  }

  start() {
    if (!browser || this.#started) return () => {};
    this.#started = true;

    this.#connectStream();

    this.#clockTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        this.now = Date.now();
      }
    }, 1_000);

    // Light safety fallback if SSE is degraded or unsupported.
    this.#fallbackTimer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const staleMs = Date.now() - this.lastEventAt;
      if (!this.#es || this.#es.readyState !== EventSource.OPEN || staleMs > 25_000) {
        this.#pollFallback();
      }
    }, 8_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        this.now = Date.now();
        this.#pollFallback();
        if (!this.#es || this.#es.readyState === EventSource.CLOSED) {
          this.#connectStream();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      this.#started = false;
      document.removeEventListener('visibilitychange', onVisibility);
      if (this.#es) {
        this.#es.close();
        this.#es = null;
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
