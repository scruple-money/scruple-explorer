import { getConfig } from './config.js';
import { RpcError } from './rpc.js';

const MAX_BATCH_SIZE = 100;
const WS_PING_INTERVAL_MS = 45_000;
const WS_RECONNECT_INITIAL_MS = 1_000;
const WS_RECONNECT_MAX_MS = 5_000;

let nextRpcId = 1;

export class ElectrumError extends RpcError {
  /**
   * @param {string} message
   * @param {'unreachable'|'http'|'rpc'|'timeout'|'parse'|'config'|'notfound'|'badrequest'} code
   * @param {number | null} [rpcCode]
   */
  constructor(message, code = 'rpc', rpcCode = null) {
    super(message, code);
    this.name = 'ElectrumError';
    this.rpcCode = rpcCode;
  }
}

/** Map a Scruple Electrum JSON-RPC 2.0 error code (`PROTOCOL.md` §6) to an explorer error code. */
function mapElectrumRpcCode(rpcCode) {
  switch (rpcCode) {
    case -32001:
      return 'notfound';
    case -32006:
    case -32602:
    case -32600:
      return 'badrequest';
    case -32005:
      return 'unreachable';
    default:
      return 'rpc';
  }
}

function getElectrumSettings() {
  const config = getConfig();
  if (!config.electrumUrl) {
    throw new ElectrumError(
      'SCRUPLE_ELECTRUM_URL is not configured.',
      'config'
    );
  }
  return {
    url: config.electrumUrl,
    timeoutMs: config.electrumTimeoutMs
  };
}

/** Convert configured HTTP(S) `SCRUPLE_ELECTRUM_URL` into its WebSocket `/ws` URL. */
export function electrumWsUrl() {
  const { url } = getElectrumSettings();
  const wsBase = url.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
  return `${wsBase}/ws`;
}

/**
 * Perform a raw JSON-RPC 2.0 HTTP POST against `scruple-electrum` (`POST /`).
 * Accepts either a single request object or a batch array.
 */
async function postJsonRpc(payload) {
  const { url, timeoutMs } = getElectrumSettings();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(`${url}/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new ElectrumError(
        `Electrum RPC timed out after ${timeoutMs} ms at ${url}.`,
        'timeout'
      );
    }
    throw new ElectrumError(
      `Electrum server unreachable at ${url}. (${error?.message ?? String(error)})`,
      'unreachable'
    );
  } finally {
    clearTimeout(timeout);
  }

  let body;
  try {
    body = await response.json();
  } catch (error) {
    if (!response.ok) {
      throw new ElectrumError(
        `Electrum server returned HTTP ${response.status} from ${url}.`,
        'http'
      );
    }
    throw new ElectrumError(
      `Electrum server returned invalid JSON: ${error?.message ?? String(error)}`,
      'parse'
    );
  }

  if (!response.ok && body && !Array.isArray(body) && body.error) {
    const rpcCode = typeof body.error.code === 'number' ? body.error.code : null;
    const message =
      typeof body.error.message === 'string'
        ? body.error.message
        : `Electrum RPC failed with HTTP ${response.status}.`;
    throw new ElectrumError(message, mapElectrumRpcCode(rpcCode), rpcCode);
  }

  if (!response.ok) {
    throw new ElectrumError(
      `Electrum server returned HTTP ${response.status} from ${url}.`,
      'http'
    );
  }

  return body;
}

/**
 * Call a single Electrum JSON-RPC 2.0 method (`POST /`).
 *
 * @param {string} method
 * @param {unknown[] | Record<string, unknown>} [params]
 */
export async function electrumCall(method, params = []) {
  const id = nextRpcId++;
  const body = await postJsonRpc({
    jsonrpc: '2.0',
    id,
    method,
    params
  });

  if (!body || typeof body !== 'object') {
    throw new ElectrumError(`Electrum method '${method}' returned an empty response.`, 'parse');
  }
  if (body.error) {
    const rpcCode = typeof body.error.code === 'number' ? body.error.code : null;
    const message =
      typeof body.error.message === 'string'
        ? body.error.message
        : `Electrum method '${method}' failed.`;
    throw new ElectrumError(message, mapElectrumRpcCode(rpcCode), rpcCode);
  }
  return body.result;
}

/**
 * Execute multiple Electrum JSON-RPC 2.0 calls in one or more HTTP batch requests.
 * Returns settled results matching the order of `calls`.
 *
 * @param {Array<{ method: string, params?: unknown[] | Record<string, unknown> }>} calls
 * @returns {Promise<Array<{ status: 'fulfilled', value: any } | { status: 'rejected', reason: ElectrumError }>>}
 */
export async function electrumBatchSettled(calls) {
  if (!Array.isArray(calls) || calls.length === 0) return [];
  if (calls.length === 1) {
    try {
      const value = await electrumCall(calls[0].method, calls[0].params ?? []);
      return [{ status: 'fulfilled', value }];
    } catch (error) {
      return [
        {
          status: 'rejected',
          reason:
            error instanceof ElectrumError
              ? error
              : new ElectrumError(error?.message ?? String(error), 'rpc')
        }
      ];
    }
  }

  const settled = new Array(calls.length);
  for (let start = 0; start < calls.length; start += MAX_BATCH_SIZE) {
    const slice = calls.slice(start, start + MAX_BATCH_SIZE);
    const ids = slice.map(() => nextRpcId++);
    const payload = slice.map((call, index) => ({
      jsonrpc: '2.0',
      id: ids[index],
      method: call.method,
      params: call.params ?? []
    }));

    const response = await postJsonRpc(payload);
    if (!Array.isArray(response)) {
      throw new ElectrumError('Electrum batch call did not return a JSON array.', 'parse');
    }

    const byId = new Map();
    for (const item of response) {
      if (item && typeof item === 'object' && item.id !== undefined && item.id !== null) {
        byId.set(item.id, item);
      }
    }

    for (let i = 0; i < slice.length; i += 1) {
      const item = byId.get(ids[i]);
      if (!item) {
        settled[start + i] = {
          status: 'rejected',
          reason: new ElectrumError(
            `Missing batch response for '${slice[i].method}'.`,
            'parse'
          )
        };
      } else if (item.error) {
        const rpcCode = typeof item.error.code === 'number' ? item.error.code : null;
        const message =
          typeof item.error.message === 'string'
            ? item.error.message
            : `Electrum method '${slice[i].method}' failed.`;
        settled[start + i] = {
          status: 'rejected',
          reason: new ElectrumError(message, mapElectrumRpcCode(rpcCode), rpcCode)
        };
      } else {
        settled[start + i] = {
          status: 'fulfilled',
          value: item.result
        };
      }
    }
  }

  return settled;
}

/**
 * Execute multiple Electrum JSON-RPC 2.0 calls in a batch, throwing on the first error.
 *
 * @param {Array<{ method: string, params?: unknown[] | Record<string, unknown> }>} calls
 */
export async function electrumBatch(calls) {
  const settled = await electrumBatchSettled(calls);
  return settled.map((entry) => {
    if (entry.status === 'rejected') throw entry.reason;
    return entry.value;
  });
}

/**
 * Fetch `GET /health` from `scruple-electrum`.
 * Parses the JSON payload even when HTTP status is 503 (e.g. while syncing).
 */
export async function electrumHealth() {
  const { url, timeoutMs } = getElectrumSettings();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(`${url}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new ElectrumError(
        `Electrum /health timed out after ${timeoutMs} ms at ${url}.`,
        'timeout'
      );
    }
    throw new ElectrumError(
      `Electrum server unreachable at ${url}. (${error?.message ?? String(error)})`,
      'unreachable'
    );
  } finally {
    clearTimeout(timeout);
  }

  let body;
  try {
    body = await response.json();
  } catch (error) {
    throw new ElectrumError(
      `Electrum /health returned invalid JSON (HTTP ${response.status}): ${error?.message ?? String(error)}`,
      'parse'
    );
  }

  return {
    ...body,
    httpStatus: response.status
  };
}

/**
 * Create a lightweight WebSocket subscription client for `scruple-electrum` (`/ws`).
 * Subscribes to `blockchain.headers.subscribe` and `blockchain.dsproof.subscribe`
 * so the explorer's SSE stream receives sub-second block and DSProof pushes.
 *
 * @param {{
 *   onTip?: (header: any) => void,
 *   onDsProof?: (proof: any) => void,
 *   onStatus?: (connected: boolean) => void
 * }} callbacks
 */
export function createElectrumLiveClient({ onTip, onDsProof, onStatus } = {}) {
  let ws = null;
  let stopped = false;
  let reconnectTimer = null;
  let pingTimer = null;
  let backoffMs = WS_RECONNECT_INITIAL_MS;
  let subId = 1;

  function clearTimers() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  }

  function scheduleReconnect() {
    if (stopped || reconnectTimer) return;
    const delay = backoffMs;
    backoffMs = Math.min(WS_RECONNECT_MAX_MS, backoffMs * 2);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
    reconnectTimer.unref?.();
  }

  function sendJson(payload) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Connection is closing; close handler will schedule reconnect.
    }
  }

  function connect() {
    if (stopped || typeof WebSocket !== 'function') return;
    let url;
    try {
      url = electrumWsUrl();
    } catch {
      return;
    }

    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    const currentWs = ws;

    currentWs.addEventListener('open', () => {
      if (stopped || ws !== currentWs) {
        try {
          currentWs.close();
        } catch {
          // Ignore.
        }
        return;
      }
      backoffMs = WS_RECONNECT_INITIAL_MS;
      onStatus?.(true);

      // Subscribe to chain tip headers and 0-conf double-spend fraud proofs in a single batch.
      sendJson([
        {
          jsonrpc: '2.0',
          id: subId++,
          method: 'blockchain.headers.subscribe',
          params: []
        },
        {
          jsonrpc: '2.0',
          id: subId++,
          method: 'blockchain.dsproof.subscribe',
          params: []
        }
      ]);

      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        sendJson({
          jsonrpc: '2.0',
          id: subId++,
          method: 'server.ping',
          params: []
        });
      }, WS_PING_INTERVAL_MS);
      pingTimer.unref?.();
    });

    currentWs.addEventListener('message', (event) => {
      if (stopped || ws !== currentWs) return;
      let parsed;
      try {
        parsed = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const msg of items) {
        if (!msg || typeof msg !== 'object') continue;
        // Push notification (no id)
        if (msg.method === 'blockchain.headers.subscribe' && Array.isArray(msg.params)) {
          if (msg.params[0]) onTip?.(msg.params[0]);
        } else if (msg.method === 'blockchain.dsproof.subscribe' && Array.isArray(msg.params)) {
          if (msg.params[0]) onDsProof?.(msg.params[0]);
        }
      }
    });

    currentWs.addEventListener('error', () => {
      // Close event handles cleanup & reconnect.
    });

    currentWs.addEventListener('close', () => {
      if (ws === currentWs) {
        ws = null;
      }
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      onStatus?.(false);
      if (!stopped) scheduleReconnect();
    });
  }

  connect();

  return {
    stop() {
      stopped = true;
      clearTimers();
      if (ws) {
        const active = ws;
        ws = null;
        try {
          active.close();
        } catch {
          // Ignore close errors.
        }
      }
    }
  };
}
