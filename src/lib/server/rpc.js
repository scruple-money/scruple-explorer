import { getConfig, readCookie, RpcConfigError } from './config.js';

export class RpcError extends Error {
  /**
   * @param {string} message
   * @param {'unreachable'|'http'|'rpc'|'timeout'|'parse'|'config'|'notfound'|'badrequest'} code
   */
  constructor(message, code = 'rpc') {
    super(message);
    this.name = 'RpcError';
    this.code = code;
  }
}

/** True when the node does not implement a method (older node build). */
export function isUnknownMethod(error) {
  return (
    error instanceof RpcError &&
    typeof error.message === 'string' &&
    /unknown rpc method|method not found/i.test(error.message)
  );
}

/**
 * Call the Scruple node's cookie-authenticated JSON-RPC endpoint.
 * Throws RpcError with a safe message; the cookie is never included in errors.
 */
export async function rpc(method, params = {}) {
  const config = getConfig();
  if (!config.rpcUrl) {
    throw new RpcError(
      'No local node RPC URL configured (running in Electrum-only mode).',
      'config'
    );
  }
  let cookie;
  try {
    cookie = await readCookie();
  } catch (error) {
    if (error instanceof RpcConfigError) {
      throw new RpcError(error.message, 'config');
    }
    throw error;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  let response;
  try {
    response = await fetch(config.rpcUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Scruple-Cookie': cookie
      },
      body: JSON.stringify({ method, params }),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new RpcError(
        `Node RPC timed out after ${config.timeoutMs} ms at ${config.rpcUrl}.`,
        'timeout'
      );
    }
    throw new RpcError(
      `Node RPC unreachable at ${config.rpcUrl}. Is the node running and bound to localhost? ` +
        `(${error?.message ?? String(error)})`,
      'unreachable'
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new RpcError(`Node RPC returned HTTP ${response.status} from ${config.rpcUrl}.`, 'http');
  }

  let body;
  try {
    body = await response.json();
  } catch (error) {
    throw new RpcError(
      `Node RPC returned invalid JSON: ${error?.message ?? String(error)}`,
      'parse'
    );
  }

  if (!body || body.ok !== true) {
    const message =
      typeof body?.error === 'string' ? body.error : `Node RPC method '${method}' failed.`;
    throw new RpcError(message, 'rpc');
  }
  return body.result;
}
