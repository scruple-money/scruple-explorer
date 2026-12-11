import dns from 'node:dns/promises';
import net from 'node:net';
import { isPrivateOrReservedIp, parsePeerAddr } from '$lib/analytics.js';

/**
 * Passive, read-only Scruple P2P network crawler (explorer-side only).
 *
 * Speaks Scruple's exact binary wire protocol (`[4B magic][1B kind][4B len LE][payload]`)
 * to probe peer reachability, consensus height/tip, handshake RTT, and gossiped peer
 * lists (`MSG_HELLO` + `MSG_GET_PEERS` -> `MSG_PEERS`).
 *
 * Always advertises an empty `listen_addr` ("") in `MSG_HELLO` so remote peers treat
 * this connection as an ephemeral client and never gossip or probe the explorer back.
 */

const MSG_HELLO = 1;
const MSG_GET_PEERS = 10;
const MSG_PEERS = 11;
const MAX_FRAME_LEN = 1_000_128;

const NETWORK_P2P = {
  mainnet: {
    magic: Buffer.from('XSL1', 'ascii'),
    defaultPort: 18333,
    dnsSeeds: [
      'seed1.scruple.money:18333',
      'seed2.scruple.money:18333',
      'seed3.scruple.money:18333'
    ]
  },
  testnet: {
    magic: Buffer.from('XSLT', 'ascii'),
    defaultPort: 28333,
    dnsSeeds: [
      'seed1.testnet.scruple.money:28333',
      'seed2.testnet.scruple.money:28333',
      'seed3.testnet.scruple.money:28333'
    ]
  },
  devnet: {
    magic: Buffer.from('XSLD', 'ascii'),
    defaultPort: 18333,
    dnsSeeds: []
  }
};

function getNetworkP2p(network) {
  const key = String(network ?? 'mainnet').toLowerCase();
  return NETWORK_P2P[key] ?? NETWORK_P2P.mainnet;
}

function encodeFrame(magic, kind, payload = Buffer.alloc(0)) {
  const header = Buffer.alloc(9);
  magic.copy(header, 0, 0, 4);
  header[4] = kind;
  header.writeUInt32LE(payload.length, 5);
  return payload.length > 0 ? Buffer.concat([header, payload]) : header;
}

function encodeHello(height, tipHashHex) {
  const buf = Buffer.alloc(42);
  const safeHeight = Number.isFinite(Number(height)) && Number(height) >= 0 ? BigInt(Math.trunc(Number(height))) : 0n;
  buf.writeBigUInt64LE(safeHeight, 0);
  if (typeof tipHashHex === 'string' && /^[0-9a-fA-F]{64}$/.test(tipHashHex)) {
    Buffer.from(tipHashHex, 'hex').copy(buf, 8, 0, 32);
  }
  // listen_addr length = 0 (passive crawler, never gossiped).
  buf.writeUInt16LE(0, 40);
  return buf;
}

function decodeHello(payload) {
  if (!Buffer.isBuffer(payload) || payload.length < 42) return null;
  const height = Number(payload.readBigUInt64LE(0));
  const tipHash = payload.subarray(8, 40).toString('hex');
  const addrLen = payload.readUInt16LE(40);
  if (addrLen > 128 || payload.length !== 42 + addrLen) return null;
  const advertisedAddr = addrLen > 0 ? payload.subarray(42, 42 + addrLen).toString('utf8') : null;
  return { height, tipHash, advertisedAddr };
}

function decodePeers(payload) {
  if (!Buffer.isBuffer(payload) || payload.length < 2) return null;
  const count = payload.readUInt16LE(0);
  if (count > 64) return null;
  let offset = 2;
  const peers = [];
  for (let i = 0; i < count; i += 1) {
    if (offset + 2 > payload.length) return null;
    const len = payload.readUInt16LE(offset);
    offset += 2;
    if (len === 0 || len > 128 || offset + len > payload.length) return null;
    peers.push(payload.subarray(offset, offset + len).toString('utf8'));
    offset += len;
  }
  if (offset !== payload.length) return null;
  return peers;
}

/**
 * Probe a single Scruple P2P endpoint with MSG_HELLO + MSG_GET_PEERS.
 * Never throws; resolves with reachability, height, tipHash, rttMs, and gossiped peers.
 */
export function probePeer({ host, port, network = 'mainnet', height = 0, tipHash = '', timeoutMs = 3_500 }) {
  const { magic } = getNetworkP2p(network);

  return new Promise((resolve) => {
    let settled = false;
    const startedAt = Date.now();
    let buffer = Buffer.alloc(0);
    let hello = null;
    let handshakeRttMs = null;
    let gossipPeers = [];
    let getPeersSent = false;

    const sock = net.createConnection({ host, port });

    function finish(result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      sock.removeAllListeners();
      sock.destroy();
      resolve(result);
    }

    const timer = setTimeout(() => {
      finish({
        reachable: Boolean(hello),
        height: hello?.height ?? null,
        tipHash: hello?.tipHash ?? null,
        advertisedAddr: hello?.advertisedAddr ?? null,
        rttMs: handshakeRttMs,
        peers: gossipPeers,
        error: hello ? null : 'timeout'
      });
    }, timeoutMs);
    timer.unref?.();

    sock.on('error', (err) => {
      finish({
        reachable: Boolean(hello),
        height: hello?.height ?? null,
        tipHash: hello?.tipHash ?? null,
        advertisedAddr: hello?.advertisedAddr ?? null,
        rttMs: handshakeRttMs,
        peers: gossipPeers,
        error: hello ? null : err?.code || err?.message || 'connect_error'
      });
    });

    sock.on('close', () => {
      finish({
        reachable: Boolean(hello),
        height: hello?.height ?? null,
        tipHash: hello?.tipHash ?? null,
        advertisedAddr: hello?.advertisedAddr ?? null,
        rttMs: handshakeRttMs,
        peers: gossipPeers,
        error: hello ? null : 'closed'
      });
    });

    sock.on('connect', () => {
      try {
        sock.write(encodeFrame(magic, MSG_HELLO, encodeHello(height, tipHash)));
      } catch (err) {
        finish({ reachable: false, height: null, tipHash: null, advertisedAddr: null, rttMs: null, peers: [], error: err?.message || 'write_error' });
      }
    });

    sock.on('data', (chunk) => {
      buffer = buffer.length > 0 ? Buffer.concat([buffer, chunk]) : chunk;
      // Guard memory against misbehaving peers.
      if (buffer.length > MAX_FRAME_LEN + 64) {
        finish({
          reachable: Boolean(hello),
          height: hello?.height ?? null,
          tipHash: hello?.tipHash ?? null,
          advertisedAddr: hello?.advertisedAddr ?? null,
          rttMs: handshakeRttMs,
          peers: gossipPeers,
          error: 'oversized_frame'
        });
        return;
      }

      while (buffer.length >= 9) {
        if (!buffer.subarray(0, 4).equals(magic)) {
          finish({
            reachable: false,
            height: null,
            tipHash: null,
            advertisedAddr: null,
            rttMs: null,
            peers: [],
            error: 'bad_magic'
          });
          return;
        }
        const kind = buffer[4];
        const len = buffer.readUInt32LE(5);
        if (len > MAX_FRAME_LEN) {
          finish({
            reachable: Boolean(hello),
            height: hello?.height ?? null,
            tipHash: hello?.tipHash ?? null,
            advertisedAddr: hello?.advertisedAddr ?? null,
            rttMs: handshakeRttMs,
            peers: gossipPeers,
            error: 'oversized_frame'
          });
          return;
        }
        if (buffer.length < 9 + len) break;

        const payload = buffer.subarray(9, 9 + len);
        buffer = buffer.subarray(9 + len);

        if (kind === MSG_HELLO && !hello) {
          const decoded = decodeHello(payload);
          if (!decoded) {
            finish({ reachable: false, height: null, tipHash: null, advertisedAddr: null, rttMs: null, peers: [], error: 'bad_hello' });
            return;
          }
          hello = decoded;
          handshakeRttMs = Math.max(1, Date.now() - startedAt);
          if (!getPeersSent) {
            getPeersSent = true;
            try {
              sock.write(encodeFrame(magic, MSG_GET_PEERS));
            } catch {
              finish({
                reachable: true,
                height: hello.height,
                tipHash: hello.tipHash,
                advertisedAddr: hello.advertisedAddr,
                rttMs: handshakeRttMs,
                peers: [],
                error: null
              });
              return;
            }
          }
        } else if (kind === MSG_PEERS) {
          const decoded = decodePeers(payload);
          if (decoded) gossipPeers = decoded;
          finish({
            reachable: Boolean(hello),
            height: hello?.height ?? null,
            tipHash: hello?.tipHash ?? null,
            advertisedAddr: hello?.advertisedAddr ?? null,
            rttMs: handshakeRttMs,
            peers: gossipPeers,
            error: null
          });
          return;
        }
      }
    });
  });
}

/** Resolve DNS seed entries (`host:port`) into `ip:port` addresses. */
async function resolveDnsSeeds(network) {
  const { dnsSeeds } = getNetworkP2p(network);
  if (dnsSeeds.length === 0) return [];

  const resolved = [];
  await Promise.allSettled(
    dnsSeeds.map(async (entry) => {
      const parsed = parsePeerAddr(entry);
      if (!parsed) return;
      let dnsTimer = null;
      try {
        const records = await Promise.race([
          dns.lookup(parsed.host, { all: true }),
          new Promise((_, reject) => {
            dnsTimer = setTimeout(() => reject(new Error('dns_timeout')), 3_000);
            dnsTimer.unref?.();
          })
        ]);
        for (const rec of records ?? []) {
          if (!rec?.address) continue;
          const ip = rec.address.startsWith('::ffff:') ? rec.address.slice(7) : rec.address;
          const key = ip.includes(':') ? `[${ip}]:${parsed.port}` : `${ip}:${parsed.port}`;
          resolved.push({ host: ip, port: parsed.port, key, seedHost: parsed.host });
        }
      } catch {
        // Seed domain may not resolve in offline/devnet environments.
      } finally {
        if (dnsTimer) clearTimeout(dnsTimer);
      }
    })
  );
  return resolved;
}

/**
 * Crawl the Scruple P2P network starting from local node peers, DNS seeds, and
 * previously seen peers. Strictly bounded in concurrency and node count.
 */
export async function crawlNetwork({
  network = 'mainnet',
  height = 0,
  tipHash = '',
  localConnectedPeers = [],
  localKnownPeers = [],
  previouslySeenPeers = [],
  crawlPublic = true,
  maxPeers = 256,
  concurrency = 8
} = {}) {
  const startedAt = Date.now();
  /** @type {Map<string, any>} */
  const registry = new Map();
  /** @type {string[]} */
  const queue = [];
  const enqueued = new Set();

  function upsertPeer(rawAddr, patch = {}) {
    const parsed = parsePeerAddr(rawAddr);
    if (!parsed) return null;
    const isPrivate = isPrivateOrReservedIp(parsed.host);
    const existing = registry.get(parsed.key);
    if (!existing) {
      const record = {
        addr: parsed.key,
        host: parsed.host,
        port: parsed.port,
        isPrivate,
        reachable: false,
        connectedToLocal: false,
        direction: null,
        height: null,
        tipHash: null,
        advertisedAddr: null,
        rttMs: null,
        sources: new Set(),
        lastSeen: null,
        error: null
      };
      registry.set(parsed.key, record);
    }
    const rec = registry.get(parsed.key);
    if (patch.source) rec.sources.add(patch.source);
    if (patch.connectedToLocal) {
      rec.connectedToLocal = true;
      rec.reachable = true;
      rec.lastSeen = Math.floor(Date.now() / 1000);
    }
    if (patch.direction) rec.direction = patch.direction;
    if (Number.isFinite(Number(patch.height)) && (rec.height === null || Number(patch.height) > rec.height)) {
      rec.height = Number(patch.height);
    }
    if (Number.isFinite(Number(patch.rttMs)) && rec.rttMs === null) {
      rec.rttMs = Number(patch.rttMs);
    }
    if (patch.advertisedAddr && !rec.advertisedAddr) {
      rec.advertisedAddr = patch.advertisedAddr;
    }

    if (crawlPublic && !isPrivate && !enqueued.has(parsed.key) && enqueued.size < maxPeers) {
      enqueued.add(parsed.key);
      queue.push(parsed.key);
    }
    return rec;
  }

  // 1. Seed with connected peers from local node's `peers` RPC.
  for (const p of localConnectedPeers ?? []) {
    if (!p) continue;
    const primary = p.advertised_addr || p.addr;
    if (primary) {
      upsertPeer(primary, {
        source: 'local-connected',
        connectedToLocal: true,
        direction: p.direction ?? null,
        height: p.best_height ?? null,
        rttMs: p.rtt_ms ?? null,
        advertisedAddr: p.advertised_addr ?? null
      });
    }
    // If inbound peer has a different advertised address than remote socket, track only canonical public if different.
    if (p.addr && p.advertised_addr && p.addr !== p.advertised_addr) {
      const parsedAddr = parsePeerAddr(p.addr);
      const parsedAdv = parsePeerAddr(p.advertised_addr);
      if (parsedAddr && parsedAdv && parsedAddr.host !== parsedAdv.host) {
        upsertPeer(p.addr, {
          source: 'local-connected',
          connectedToLocal: true,
          direction: p.direction ?? null,
          height: p.best_height ?? null,
          rttMs: p.rtt_ms ?? null
        });
      }
    }
  }

  // 2. Seed with local node's known peer table (`info.peers`).
  for (const addr of localKnownPeers ?? []) {
    upsertPeer(addr, { source: 'local-known' });
  }

  // 3. Seed with previously seen peers from our explorer cache.
  for (const addr of previouslySeenPeers ?? []) {
    upsertPeer(addr, { source: 'cached' });
  }

  // 4. Seed with DNS seeds (when crawling is enabled).
  if (crawlPublic) {
    const dnsPeers = await resolveDnsSeeds(network);
    for (const seed of dnsPeers) {
      upsertPeer(seed.key, { source: 'dns-seed' });
    }
  }

  // 5. BFS crawl public peers with bounded concurrency.
  let probedCount = 0;
  if (crawlPublic && queue.length > 0) {
    let cursor = 0;
    async function worker() {
      for (;;) {
        const idx = cursor;
        cursor += 1;
        if (idx >= queue.length) return;
        const key = queue[idx];
        const rec = registry.get(key);
        if (!rec || rec.isPrivate) continue;

        probedCount += 1;
        const res = await probePeer({
          host: rec.host,
          port: rec.port,
          network,
          height,
          tipHash,
          timeoutMs: 3_500
        });

        if (res.reachable) {
          rec.reachable = true;
          rec.lastSeen = Math.floor(Date.now() / 1000);
          rec.error = null;
          if (Number.isFinite(Number(res.height))) rec.height = Number(res.height);
          if (res.tipHash) rec.tipHash = res.tipHash;
          if (res.advertisedAddr) rec.advertisedAddr = res.advertisedAddr;
          if (Number.isFinite(Number(res.rttMs))) rec.rttMs = Number(res.rttMs);

          for (const gossipAddr of res.peers ?? []) {
            upsertPeer(gossipAddr, { source: 'p2p-gossip' });
          }
        } else if (!rec.connectedToLocal) {
          rec.reachable = false;
          rec.error = res.error || 'unreachable';
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, queue.length)) }, () => worker()));
  }

  const nodes = Array.from(registry.values())
    .map((rec) => ({
      ...rec,
      sources: Array.from(rec.sources)
    }))
    .sort((a, b) => {
      if (a.reachable !== b.reachable) return a.reachable ? -1 : 1;
      if (a.connectedToLocal !== b.connectedToLocal) return a.connectedToLocal ? -1 : 1;
      if ((b.height ?? -1) !== (a.height ?? -1)) return (b.height ?? -1) - (a.height ?? -1);
      return a.addr.localeCompare(b.addr);
    });

  return {
    crawledAt: Math.floor(Date.now() / 1000),
    durationMs: Date.now() - startedAt,
    crawlEnabled: crawlPublic,
    probedCount,
    nodes
  };
}
