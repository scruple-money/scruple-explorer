/**
 * Pure address history normalization and balance summary helpers.
 *
 * Dependency-free and safe to import on both the SvelteKit server and the browser.
 *
 * The node's `address_history` RPC classifies `direction` from a multi-address
 * wallet perspective (marking any tx with wallet inputs + external outputs as
 * "sent"). On a single-address explorer page, a consolidation or multi-party
 * transaction can spend inputs from this address while paying a larger output
 * back to this address (net positive). We derive the address-scoped direction
 * from the signed net flow (`wallet_outputs - wallet_inputs`) and keep
 * confirmed UTXO totals separated from unconfirmed mempool activity so
 * `received - sent === confirmed balance` holds consistently.
 */

import { asBigInt } from './format.js';

const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * Sum grain amounts across an array as an exact bigint.
 *
 * @template T
 * @param {T[] | null | undefined} items
 * @param {(item: T) => unknown} selector
 * @returns {bigint}
 */
export function sumBigInt(items, selector) {
  let total = 0n;
  for (const item of items ?? []) {
    const value = asBigInt(selector(item));
    if (value !== null) total += value;
  }
  return total;
}

/**
 * Build a stable string key for a Scruple outpoint (`height:tx_index:out_index`).
 *
 * @param {{ height?: number | string, tx_index?: number | string, out_index?: number | string } | null | undefined} outpoint
 * @returns {string | null}
 */
export function outpointKey(outpoint) {
  if (!outpoint || typeof outpoint !== 'object') return null;
  if (outpoint.height == null || outpoint.tx_index == null || outpoint.out_index == null) {
    return null;
  }
  return `${outpoint.height}:${outpoint.tx_index}:${outpoint.out_index}`;
}

/**
 * Compute gross input, gross output, and signed net flow for an address history entry.
 *
 * @param {Record<string, any>} entry
 * @returns {{ inTotal: bigint, outTotal: bigint, net: bigint }}
 */
export function entryFlowTotals(entry) {
  const hasInputs = Array.isArray(entry?.wallet_inputs);
  const hasOutputs = Array.isArray(entry?.wallet_outputs);
  if (hasInputs || hasOutputs) {
    const inTotal = sumBigInt(entry?.wallet_inputs, (item) => item?.amount);
    const outTotal = sumBigInt(entry?.wallet_outputs, (item) => item?.amount);
    return {
      inTotal,
      outTotal,
      net: outTotal - inTotal
    };
  }
  const net = asBigInt(entry?.amount) ?? 0n;
  return {
    inTotal: net < 0n ? -net : 0n,
    outTotal: net > 0n ? net : 0n,
    net
  };
}

/**
 * Classify a history entry's direction for a single-address view using its
 * coinbase flag and signed net delta (`wallet_outputs - wallet_inputs`).
 *
 * @param {Record<string, any>} entry
 * @param {bigint} [netOverride]
 * @returns {'mined' | 'received' | 'sent' | 'self'}
 */
export function classifyAddressHistoryDirection(entry, netOverride) {
  if (entry?.coinbase || entry?.direction === 'mined') return 'mined';
  const net = netOverride !== undefined ? netOverride : entryFlowTotals(entry).net;
  if (net > 0n) return 'received';
  if (net < 0n) {
    if (Array.isArray(entry?.external_outputs)) {
      return entry.external_outputs.length === 0 ? 'self' : 'sent';
    }
    return entry?.direction === 'self' ? 'self' : 'sent';
  }
  return 'self';
}

function toJsonAmount(value) {
  if (value >= MIN_SAFE_BIGINT && value <= MAX_SAFE_BIGINT) {
    return Number(value);
  }
  return value.toString();
}

/**
 * Normalize an `address_history` RPC entry for explorer presentation and APIs:
 * strip `raw_hex`, derive an accurate address-scoped `direction`, and ensure
 * `amount` matches the signed net delta.
 *
 * @param {Record<string, any>} entry
 */
export function normalizeAddressHistoryEntry(entry) {
  const { raw_hex, ...rest } = entry ?? {};
  const { net } = entryFlowTotals(rest);
  const direction = classifyAddressHistoryDirection(rest, net);
  return {
    ...rest,
    direction,
    amount: toJsonAmount(net)
  };
}

/**
 * Compute confirmed + pending address summary metrics, normalized history,
 * pending-spend annotations on confirmed UTXOs, and pending unconfirmed outputs.
 *
 * @param {{ utxos?: Array<Record<string, any>>, history?: Array<Record<string, any>> }} input
 */
export function summarizeAddressActivity({ utxos = [], history = [] } = {}) {
  const cleanHistory = (Array.isArray(history) ? history : [])
    .map(normalizeAddressHistoryEntry)
    .sort((a, b) => {
      const aPending = a.block_height == null;
      const bPending = b.block_height == null;
      if (aPending !== bPending) return aPending ? -1 : 1;
      return Number(b.block_height ?? 0) - Number(a.block_height ?? 0);
    });

  const confirmedHistory = [];
  const pendingHistory = [];
  for (const entry of cleanHistory) {
    if (entry.block_height == null) pendingHistory.push(entry);
    else confirmedHistory.push(entry);
  }

  // Confirmed balances come authoritatively from the active UTXO set.
  const rawUtxos = Array.isArray(utxos) ? utxos : [];
  const matureBalance = sumBigInt(rawUtxos.filter((u) => u.mature), (u) => u.amount);
  const immatureBalance = sumBigInt(rawUtxos.filter((u) => !u.mature), (u) => u.amount);
  const totalBalance = matureBalance + immatureBalance;

  // Confirmed gross received / sent from confirmed history so
  // `received - sent === confirmed balance` when full history is present.
  let received = 0n;
  let sent = 0n;
  let fees = 0n;
  for (const entry of confirmedHistory) {
    const { inTotal, outTotal, net } = entryFlowTotals(entry);
    received += outTotal;
    sent += inTotal;
    // Only net-outflow confirmed transactions represent fees attributable to this address.
    if (net < 0n && !entry.coinbase) {
      const fee = asBigInt(entry.fee);
      if (fee !== null && fee > 0n) fees += fee;
    }
  }

  // Unconfirmed mempool activity tracked separately from confirmed totals.
  let pendingReceived = 0n;
  let pendingSent = 0n;
  const pendingSpentOutpoints = new Map();
  const pendingOutputs = [];
  for (const entry of pendingHistory) {
    const { inTotal, outTotal } = entryFlowTotals(entry);
    pendingReceived += outTotal;
    pendingSent += inTotal;

    for (const input of entry.wallet_inputs ?? []) {
      const key = outpointKey(input?.outpoint);
      if (key && entry.txid && !pendingSpentOutpoints.has(key)) {
        pendingSpentOutpoints.set(key, entry.txid);
      }
    }
    for (const output of entry.wallet_outputs ?? []) {
      pendingOutputs.push({
        txid: entry.txid ?? null,
        out_index: output?.out_index ?? null,
        amount: output?.amount ?? null,
        addr_hash: output?.addr_hash ?? null
      });
    }
  }

  const pendingBalance = pendingReceived - pendingSent;
  const rawProjected = totalBalance + pendingBalance;
  const projectedBalance = rawProjected < 0n ? 0n : rawProjected;

  const annotatedUtxos = rawUtxos
    .map((u) => ({
      ...u,
      spending_txid: pendingSpentOutpoints.get(outpointKey(u.outpoint)) ?? null
    }))
    .sort((a, b) => Number(b.outpoint?.height ?? 0) - Number(a.outpoint?.height ?? 0));

  return {
    balance: matureBalance.toString(),
    immature: immatureBalance.toString(),
    totalBalance: totalBalance.toString(),
    pendingBalance: pendingBalance.toString(),
    projectedBalance: projectedBalance.toString(),
    received: received.toString(),
    sent: sent.toString(),
    pendingReceived: pendingReceived.toString(),
    pendingSent: pendingSent.toString(),
    fees: fees.toString(),
    txCount: cleanHistory.length,
    pending: pendingHistory.length,
    utxoCount: annotatedUtxos.length,
    utxos: annotatedUtxos,
    pendingOutputs,
    history: cleanHistory
  };
}
