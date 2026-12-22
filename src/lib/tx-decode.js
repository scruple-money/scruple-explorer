/**
 * Canonical Scruple (XSL / ℈) transaction wire decoder and cryptographic inspector.
 *
 * Implements the exact canonical binary format from SPEC.md §2–§4 and SQIsign Round-3
 * Level 1 (`p324_3`) public key (83 B) and compressed signature (176 B) field layouts.
 *
 * Pure JS, zero dependencies — safe to run in SvelteKit SSR, API routes, and browser.
 */

import { blake3DomainHex, bytesToHex } from './blake3.js';
import {
  formatAddressBech32m,
  formatAddressLegacy,
  isHex64,
  MAX_TX_BYTES,
  normalizeNetwork
} from './format.js';

export const PK_LEN = 83;
export const SIG_LEN = 176;
export const HASH_LEN = 32;
export const MIN_TX_AUTH_BYTES = 1 + PK_LEN + SIG_LEN; // 260 B
export const MAX_TX_IO = 1_024;
export const MAX_MULTISIG_KEYS = 15;
export const MAX_STANDARD_TX_OUTPUTS = 64;
export const POLICY_DUST_FLOOR_GRAINS = 5_000n;
export const CONSENSUS_MIN_OUTPUT_GRAINS = 1n;

// SQIsign Round-3 Level 1 (p324_3) parameters
const FP_ENCODED_BYTES = 41;
const CURVE_A_BYTES = 2 * FP_ENCODED_BYTES; // 82 B (Fp2: re 41 B + im 41 B)
const RESPONSE_ENTRY_BYTES = 25; // ceil(196 / 8)
const CHALLENGE_BYTES = 16; // 128 bits

/** Decode a hex string into a Uint8Array. Returns null on invalid hex. */
export function hexToBytes(hex) {
  if (typeof hex !== 'string') return null;
  const clean = hex.trim();
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** Encode a non-negative BigInt or number as canonical unsigned LEB128 varint bytes. */
export function encodeVarint(value) {
  let v = typeof value === 'bigint' ? value : BigInt(value);
  if (v < 0n) throw new RangeError('varint cannot be negative');
  const out = [];
  for (;;) {
    let byte = Number(v & 0x7fn);
    v >>= 7n;
    if (v !== 0n) byte |= 0x80;
    out.push(byte);
    if (v === 0n) break;
  }
  return Uint8Array.from(out);
}

/** Canonical binary decoder mirroring `scruple/src/codec.rs`. */
class Decoder {
  constructor(bytes) {
    this.bytes = bytes;
    this.pos = 0;
  }

  remaining() {
    return Math.max(0, this.bytes.length - this.pos);
  }

  readU8() {
    if (this.pos >= this.bytes.length) {
      throw new Error('Unexpected EOF while reading u8');
    }
    const v = this.bytes[this.pos];
    this.pos += 1;
    return v;
  }

  readExact(len) {
    if (this.remaining() < len) {
      throw new Error(`Unexpected EOF: needed ${len} bytes, ${this.remaining()} remaining`);
    }
    const slice = this.bytes.subarray(this.pos, this.pos + len);
    this.pos += len;
    return slice;
  }

  /** Strict canonical unsigned LEB128 varint (returns BigInt). */
  readVarintBigInt() {
    let result = 0n;
    let shift = 0n;
    for (;;) {
      const byte = this.readU8();
      const low = BigInt(byte & 0x7f);
      if (shift > 0n && byte === 0) {
        throw new Error('Non-canonical varint encoding');
      }
      if (shift === 63n && low > 1n) {
        throw new Error('Varint overflow (> u64::MAX)');
      }
      result |= low << shift;
      if ((byte & 0x80) === 0) {
        return result;
      }
      shift += 7n;
      if (shift > 63n) {
        throw new Error('Varint overflow (> 10 bytes)');
      }
    }
  }

  readVarintNumber(max) {
    const v = this.readVarintBigInt();
    if (max !== undefined && v > BigInt(max)) {
      throw new Error(`Varint ${v.toString()} exceeds max ${max}`);
    }
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error(`Varint ${v.toString()} exceeds JS safe integer`);
    }
    return Number(v);
  }
}

/** Lexicographical byte comparison: -1 if a < b, 0 if equal, 1 if a > b. */
function compareBytes(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  if (a.length === b.length) return 0;
  return a.length < b.length ? -1 : 1;
}

/** Compare two OutPoints lexicographically by `(height, tx_index, out_index)`. */
function compareOutPoints(a, b) {
  if (a.heightBig !== b.heightBig) return a.heightBig < b.heightBig ? -1 : 1;
  if (a.tx_index !== b.tx_index) return a.tx_index < b.tx_index ? -1 : 1;
  if (a.out_index !== b.out_index) return a.out_index < b.out_index ? -1 : 1;
  return 0;
}

/** Compare two Outputs lexicographically by `(addr_version, addr_hash, amount)`. */
function compareOutputs(a, b) {
  if (a.addr_version !== b.addr_version) return a.addr_version < b.addr_version ? -1 : 1;
  if (a.addr_hash !== b.addr_hash) return a.addr_hash < b.addr_hash ? -1 : 1;
  if (a.amountBig !== b.amountBig) return a.amountBig < b.amountBig ? -1 : 1;
  return 0;
}

/** Compare two `(addr_version, addr_hash)` tuples lexicographically. */
function compareAuthKey(a, b) {
  if (a.addr_version !== b.addr_version) return a.addr_version < b.addr_version ? -1 : 1;
  if (a.addr_hash !== b.addr_hash) return a.addr_hash < b.addr_hash ? -1 : 1;
  return 0;
}

/**
 * Parse an 83-byte SQIsign Round-3 Level 1 (`p324_3`) public key.
 * Layout: `E_pk.A.re` (41 B) || `E_pk.A.im` (41 B) || `hint_pk` (1 B).
 */
export function parseSqisignPubkey(pkBytes) {
  if (!(pkBytes instanceof Uint8Array) || pkBytes.length !== PK_LEN) {
    return null;
  }
  const re = pkBytes.subarray(0, FP_ENCODED_BYTES);
  const im = pkBytes.subarray(FP_ENCODED_BYTES, CURVE_A_BYTES);
  const hintPk = pkBytes[CURVE_A_BYTES];
  let allZeroA = true;
  for (let i = 0; i < CURVE_A_BYTES; i += 1) {
    if (pkBytes[i] !== 0) {
      allZeroA = false;
      break;
    }
  }
  return {
    hex: bytesToHex(pkBytes),
    bytes: PK_LEN,
    curveA: {
      reHex: bytesToHex(re),
      imHex: bytesToHex(im)
    },
    isE0: allZeroA,
    hintPk,
    hintPkHex: `0x${hintPk.toString(16).padStart(2, '0')}`,
    hintA: hintPk & 1,
    hintP: hintPk >>> 1
  };
}

/**
 * Parse a 176-byte compressed SQIsign Round-3 Level 1 (`p324_3`) signature.
 * Layout:
 *   `A_aux` (82 B: re 41 B + im 41 B)
 *   `m00` (25 B LE mod 2^196)
 *   `m01` (25 B LE mod 2^196)
 *   `m_var` (25 B LE: M_10 if m00 is odd, else M_11; 4th entry recovered via Weil pairing)
 *   `chall_coeff` (16 B LE, 128-bit Fiat-Shamir challenge)
 *   `bits` (1 B: bit 196 of M_00, M_01, M_10, M_11 in bits 0..3)
 *   `hint_aux` (1 B: basis hint for E_aux[2^198])
 *   `hint_chall` (1 B: basis hint for E_chall[2^198])
 */
export function parseSqisignCompressedSig(sigBytes) {
  if (!(sigBytes instanceof Uint8Array) || sigBytes.length !== SIG_LEN) {
    return null;
  }
  let pos = 0;
  const auxRe = sigBytes.subarray(pos, pos + FP_ENCODED_BYTES);
  pos += FP_ENCODED_BYTES;
  const auxIm = sigBytes.subarray(pos, pos + FP_ENCODED_BYTES);
  pos += FP_ENCODED_BYTES;
  const m00 = sigBytes.subarray(pos, pos + RESPONSE_ENTRY_BYTES);
  pos += RESPONSE_ENTRY_BYTES;
  const m01 = sigBytes.subarray(pos, pos + RESPONSE_ENTRY_BYTES);
  pos += RESPONSE_ENTRY_BYTES;
  const mVar = sigBytes.subarray(pos, pos + RESPONSE_ENTRY_BYTES);
  pos += RESPONSE_ENTRY_BYTES;
  const challenge = sigBytes.subarray(pos, pos + CHALLENGE_BYTES);
  pos += CHALLENGE_BYTES;
  const bits = sigBytes[pos++];
  const hintAux = sigBytes[pos++];
  const hintChall = sigBytes[pos++];

  const m00Odd = (m00[0] & 1) === 1;
  return {
    hex: bytesToHex(sigBytes),
    bytes: SIG_LEN,
    uncompressedBytes: 200,
    compressionSavedBytes: 24,
    auxCurveA: {
      reHex: bytesToHex(auxRe),
      imHex: bytesToHex(auxIm)
    },
    m00Hex: bytesToHex(m00),
    m01Hex: bytesToHex(m01),
    pivot: m00Odd ? 'm00' : 'm01',
    mVarLabel: m00Odd ? 'm10' : 'm11',
    recoveredEntry: m00Odd ? 'm11' : 'm10',
    mVarHex: bytesToHex(mVar),
    challengeHex: bytesToHex(challenge),
    bits,
    bitsHex: `0x${bits.toString(16).padStart(2, '0')}`,
    bitsFlags: {
      m00: bits & 1,
      m01: (bits >>> 1) & 1,
      m10: (bits >>> 2) & 1,
      m11: (bits >>> 3) & 1
    },
    hintAux,
    hintAuxHex: `0x${hintAux.toString(16).padStart(2, '0')}`,
    hintChall,
    hintChallHex: `0x${hintChall.toString(16).padStart(2, '0')}`
  };
}

/** Describe the scriptless spending condition for a Scruple output/input address version. */
export function describeSpendingCondition(addrVersion, multisig = null) {
  if (addrVersion === 1) {
    return {
      version: 1,
      code: 'P2SQI-v1',
      tagHex: '0x01',
      shortLabel: 'v1 Single-Key',
      label: 'Single-Key SQIsign L1',
      domain: 'scruple-addr-v1',
      formula: 'BLAKE3("scruple-addr-v1" || pubkey[83])',
      rule: 'Requires 1 valid SQIsign Round-3 Level 1 signature (176 B) from the 83 B public key matching this 32 B BLAKE3 commitment.'
    };
  }
  if (addrVersion === 2) {
    const hasMeta =
      multisig &&
      Number.isInteger(multisig.threshold) &&
      Number.isInteger(multisig.keyCount);
    return {
      version: 2,
      code: 'P2MS-SQI-v2',
      tagHex: '0x02',
      shortLabel: hasMeta
        ? `v2 ${multisig.threshold}-of-${multisig.keyCount} Multisig`
        : 'v2 M-of-N Multisig',
      label: hasMeta
        ? `Native ${multisig.threshold}-of-${multisig.keyCount} SQIsign L1 Multisig`
        : 'Native M-of-N SQIsign L1 Multisig',
      domain: 'scruple-addr-v2',
      formula: 'BLAKE3("scruple-addr-v2" || M || N || pk₀ || … || pkₙ₋₁)',
      rule: hasMeta
        ? `Requires ${multisig.threshold} valid SQIsign Round-3 Level 1 signatures from the ${multisig.keyCount} strictly ascending 83 B cosigner public keys committed by this hash.`
        : 'Requires M valid SQIsign Round-3 Level 1 signatures from N strictly ascending 83 B cosigner public keys (1 ≤ M ≤ N ≤ 15) committed by this hash.'
    };
  }
  return {
    version: addrVersion ?? null,
    code: `UNKNOWN-v${addrVersion ?? '?'}`,
    tagHex: addrVersion != null ? `0x${Number(addrVersion).toString(16).padStart(2, '0')}` : '—',
    shortLabel: `Unknown v${addrVersion ?? '?'}`,
    label: `Unsupported Address Version ${addrVersion ?? '?'}`,
    domain: null,
    formula: null,
    rule: 'Non-standard or unknown address version.'
  };
}

/** Derive v1 address hash `BLAKE3("scruple-addr-v1" || pk[83])`. */
export function deriveV1AddrHash(pkBytes) {
  return blake3DomainHex('scruple-addr-v1', pkBytes);
}

/** Derive v2 multisig address hash `BLAKE3("scruple-addr-v2" || M || N || pk_0 || ... || pk_{N-1})`. */
export function deriveV2AddrHash(threshold, pubkeyByteArrays) {
  const header = Uint8Array.from([threshold & 0xff, pubkeyByteArrays.length & 0xff]);
  return blake3DomainHex('scruple-addr-v2', header, ...pubkeyByteArrays);
}

/** Encode a single Scruple Output to canonical wire bytes (for sighash computation). */
export function encodeOutputWire(addrVersion, addrHashHex, amount) {
  const hashBytes = hexToBytes(addrHashHex);
  if (!hashBytes || hashBytes.length !== HASH_LEN) {
    throw new Error('Invalid output addr_hash for sighash encoding');
  }
  const amountBytes = encodeVarint(BigInt(amount));
  const out = new Uint8Array(1 + HASH_LEN + amountBytes.length);
  out[0] = addrVersion & 0xff;
  out.set(hashBytes, 1);
  out.set(amountBytes, 1 + HASH_LEN);
  return out;
}

/**
 * Compute Scruple's reorg-safe signature digest:
 * `BLAKE3("scruple-sighash-v1" || txid[32] || Σ(utxo.txid[32] || encode(utxo.output)))`.
 *
 * Returns lowercase 64-hex string or null if any input lacks prev_txid/output details.
 */
export function computeSighashHex(txidHex, resolvedInputs) {
  if (!isHex64(txidHex) || !Array.isArray(resolvedInputs) || resolvedInputs.length === 0) {
    return null;
  }
  const txidBytes = hexToBytes(txidHex);
  if (!txidBytes || txidBytes.length !== HASH_LEN) return null;

  const parts = [txidBytes];
  for (const inp of resolvedInputs) {
    if (
      !inp ||
      !isHex64(inp.prev_txid) ||
      !isHex64(inp.addr_hash) ||
      (inp.addr_version !== 1 && inp.addr_version !== 2) ||
      inp.amount === null ||
      inp.amount === undefined
    ) {
      return null;
    }
    const prevTxidBytes = hexToBytes(inp.prev_txid);
    if (!prevTxidBytes) return null;
    parts.push(prevTxidBytes);
    parts.push(encodeOutputWire(inp.addr_version, inp.addr_hash, inp.amount));
  }
  return blake3DomainHex('scruple-sighash-v1', ...parts);
}

/**
 * Decode a complete Scruple transaction from raw hex into wire-level anatomy,
 * spending conditions, SQIsign public keys & signatures, deduplication metrics,
 * byte-map segments, and consensus invariant checks.
 */
export function decodeTransactionHex(rawHex, options = {}) {
  const bytes = hexToBytes(rawHex);
  if (!bytes || bytes.length === 0) return null;

  const network = normalizeNetwork(options.network ?? null);
  const resolvedInputs = Array.isArray(options.resolvedInputs) ? options.resolvedInputs : [];
  const expectedTxid =
    typeof options.expectedTxid === 'string' ? options.expectedTxid.trim().toLowerCase() : null;
  const expectedWtxid =
    typeof options.expectedWtxid === 'string' ? options.expectedWtxid.trim().toLowerCase() : null;

  try {
    const dec = new Decoder(bytes);
    const segments = [];

    // 1. Flag & Header / Inputs
    const flagStart = dec.pos;
    const flag = dec.readU8();
    if (flag !== 0 && flag !== 1) {
      throw new Error(`Invalid transaction type flag 0x${flag.toString(16).padStart(2, '0')}`);
    }
    const isCoinbase = flag === 1;
    let coinbaseHeight = null;
    const inputs = [];
    let inputsStart = dec.pos;
    let inputsEnd = dec.pos;
    let headerEnd = dec.pos;

    if (isCoinbase) {
      const hBig = dec.readVarintBigInt();
      coinbaseHeight = hBig <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(hBig) : hBig.toString();
      headerEnd = dec.pos;
      segments.push({
        kind: 'header',
        label: `Coinbase flag (0x01) + height #${coinbaseHeight}`,
        start: flagStart,
        end: headerEnd,
        bytes: headerEnd - flagStart,
        hex: bytesToHex(bytes.subarray(flagStart, headerEnd))
      });
    } else {
      const inCount = dec.readVarintNumber(MAX_TX_IO);
      headerEnd = dec.pos;
      segments.push({
        kind: 'header',
        label: `Spend flag (0x00) + input_count (${inCount})`,
        start: flagStart,
        end: headerEnd,
        bytes: headerEnd - flagStart,
        hex: bytesToHex(bytes.subarray(flagStart, headerEnd))
      });

      inputsStart = dec.pos;
      for (let i = 0; i < inCount; i += 1) {
        const start = dec.pos;
        const heightBig = dec.readVarintBigInt();
        const txIndex = dec.readVarintNumber(0xffff_ffff);
        const outIndex = dec.readVarintNumber(0xffff_ffff);
        const end = dec.pos;
        const height =
          heightBig <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(heightBig) : heightBig.toString();
        const wireHex = bytesToHex(bytes.subarray(start, end));
        const resolved = resolvedInputs[i] ?? null;

        inputs.push({
          index: i,
          height,
          heightBig,
          tx_index: txIndex,
          out_index: outIndex,
          outpoint: `${height}:${txIndex}:${outIndex}`,
          wireOffset: start,
          wireBytes: end - start,
          wireHex,
          prev_txid: resolved?.prev_txid ?? null,
          amount: resolved?.amount ?? null,
          addr_version: resolved?.addr_version ?? null,
          addr_hash: resolved?.addr_hash ? String(resolved.addr_hash).toLowerCase() : null,
          address: resolved?.address ?? null,
          legacyAddress:
            resolved?.addr_version && resolved?.addr_hash
              ? formatAddressLegacy(resolved.addr_version, resolved.addr_hash)
              : null,
          authIndex: null,
          spendingCondition: null
        });

        segments.push({
          kind: 'input',
          label: `Input #${i} OutPoint (${height}:${txIndex}:${outIndex})`,
          start,
          end,
          bytes: end - start,
          hex: wireHex
        });
      }
      inputsEnd = dec.pos;
    }

    // 2. Outputs
    const outputsStart = dec.pos;
    const outCount = dec.readVarintNumber(MAX_TX_IO);
    if (dec.pos > outputsStart) {
      segments.push({
        kind: 'output',
        label: `output_count (${outCount})`,
        start: outputsStart,
        end: dec.pos,
        bytes: dec.pos - outputsStart,
        hex: bytesToHex(bytes.subarray(outputsStart, dec.pos))
      });
    }

    const outputs = [];
    for (let i = 0; i < outCount; i += 1) {
      const start = dec.pos;
      const addrVersion = dec.readU8();
      const addrHashBytes = dec.readExact(HASH_LEN);
      const addrHash = bytesToHex(addrHashBytes);
      const amountBig = dec.readVarintBigInt();
      const end = dec.pos;
      const wireHex = bytesToHex(bytes.subarray(start, end));
      const amount =
        amountBig <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amountBig) : amountBig.toString();
      const legacyAddress = formatAddressLegacy(addrVersion, addrHash);
      const bech32mAddress = network
        ? formatAddressBech32m(network, addrVersion, addrHash)
        : null;
      const condition = describeSpendingCondition(addrVersion);
      const isStandardDust = amountBig >= POLICY_DUST_FLOOR_GRAINS;

      outputs.push({
        index: i,
        addr_version: addrVersion,
        addr_hash: addrHash,
        amount,
        amountBig,
        amountStr: amountBig.toString(),
        address: bech32mAddress ?? legacyAddress,
        bech32mAddress,
        legacyAddress,
        spendingCondition: condition,
        meetsDustPolicy: isStandardDust,
        meetsConsensusMin: amountBig >= CONSENSUS_MIN_OUTPUT_GRAINS,
        wireOffset: start,
        wireBytes: end - start,
        wireHex
      });

      segments.push({
        kind: 'output',
        label: `Output #${i} (${condition.shortLabel}, ${end - start} B)`,
        start,
        end,
        bytes: end - start,
        hex: wireHex
      });
    }
    const outputsEnd = dec.pos;
    const bodyEnd = outputsEnd;
    const bodySlice = bytes.subarray(0, bodyEnd);

    // 3. Authorization / Witness section
    const authStart = dec.pos;
    const auth = [];
    let multisigOrderingValid = true;

    if (!isCoinbase) {
      const authCount = dec.readVarintNumber(MAX_TX_IO);
      segments.push({
        kind: 'auth',
        label: `auth_count (${authCount})`,
        start: authStart,
        end: dec.pos,
        bytes: dec.pos - authStart,
        hex: bytesToHex(bytes.subarray(authStart, dec.pos))
      });

      for (let i = 0; i < authCount; i += 1) {
        const entryStart = dec.pos;
        const tag = dec.readU8();

        if (tag === 1) {
          const pkBytes = dec.readExact(PK_LEN);
          const sigBytes = dec.readExact(SIG_LEN);
          const entryEnd = dec.pos;
          const wireHex = bytesToHex(bytes.subarray(entryStart, entryEnd));
          const addrHash = deriveV1AddrHash(pkBytes);
          const legacyAddress = formatAddressLegacy(1, addrHash);
          const bech32mAddress = network ? formatAddressBech32m(network, 1, addrHash) : null;
          const pubkey = parseSqisignPubkey(pkBytes);
          const signature = parseSqisignCompressedSig(sigBytes);
          const condition = describeSpendingCondition(1);

          auth.push({
            index: i,
            tag: 1,
            tagHex: '0x01',
            kind: 'single_sig',
            label: 'Single-Key SQIsign L1',
            addr_version: 1,
            addr_hash: addrHash,
            address: bech32mAddress ?? legacyAddress,
            bech32mAddress,
            legacyAddress,
            spendingCondition: condition,
            authorizedInputIndices: [],
            matchesSpentUtxo: null,
            wireOffset: entryStart,
            wireBytes: entryEnd - entryStart,
            wireHex,
            pubkey,
            signature,
            multisig: null
          });

          segments.push({
            kind: 'auth',
            label: `Auth #${i} Single-Key SQIsign L1 (1 B tag + 83 B pk + 176 B sig)`,
            start: entryStart,
            end: entryEnd,
            bytes: entryEnd - entryStart,
            hex: wireHex
          });
        } else if (tag === 2) {
          const threshold = dec.readU8();
          const keyCount = dec.readU8();
          if (threshold === 0 || keyCount === 0 || keyCount > MAX_MULTISIG_KEYS || threshold > keyCount) {
            throw new Error(`Invalid multisig header (${threshold}-of-${keyCount})`);
          }
          const pkByteList = [];
          for (let k = 0; k < keyCount; k += 1) {
            const pkBytes = dec.readExact(PK_LEN);
            if (k > 0 && compareBytes(pkByteList[k - 1], pkBytes) >= 0) {
              multisigOrderingValid = false;
            }
            pkByteList.push(pkBytes);
          }
          const sigCount = dec.readU8();
          if (sigCount !== threshold) {
            throw new Error(`Multisig signature count ${sigCount} != threshold ${threshold}`);
          }
          const rawSigs = [];
          const signedByIndex = new Map();
          for (let s = 0; s < sigCount; s += 1) {
            const signerIdx = dec.readU8();
            if (signerIdx >= keyCount) {
              throw new Error(`Multisig signer index ${signerIdx} >= key count ${keyCount}`);
            }
            if (s > 0 && rawSigs[s - 1].signerIndex >= signerIdx) {
              multisigOrderingValid = false;
            }
            const sigBytes = dec.readExact(SIG_LEN);
            signedByIndex.set(signerIdx, s);
            rawSigs.push({
              sigIndex: s,
              signerIndex: signerIdx,
              signerPubkeyHex: bytesToHex(pkByteList[signerIdx]),
              ...parseSqisignCompressedSig(sigBytes)
            });
          }
          const entryEnd = dec.pos;
          const wireHex = bytesToHex(bytes.subarray(entryStart, entryEnd));
          const addrHash = deriveV2AddrHash(threshold, pkByteList);
          const legacyAddress = formatAddressLegacy(2, addrHash);
          const bech32mAddress = network ? formatAddressBech32m(network, 2, addrHash) : null;
          const condition = describeSpendingCondition(2, { threshold, keyCount });

          const cosigners = pkByteList.map((pkBytes, idx) => {
            const fingerprint = deriveV1AddrHash(pkBytes);
            const sigPosition = signedByIndex.has(idx) ? signedByIndex.get(idx) : null;
            return {
              cosignerIndex: idx,
              signed: sigPosition !== null,
              sigPosition,
              keyFingerprint: fingerprint,
              keyV1Address: network
                ? formatAddressBech32m(network, 1, fingerprint)
                : formatAddressLegacy(1, fingerprint),
              ...parseSqisignPubkey(pkBytes)
            };
          });

          auth.push({
            index: i,
            tag: 2,
            tagHex: '0x02',
            kind: 'multisig',
            label: `${threshold}-of-${keyCount} Multisig SQIsign L1`,
            addr_version: 2,
            addr_hash: addrHash,
            address: bech32mAddress ?? legacyAddress,
            bech32mAddress,
            legacyAddress,
            spendingCondition: condition,
            authorizedInputIndices: [],
            matchesSpentUtxo: null,
            wireOffset: entryStart,
            wireBytes: entryEnd - entryStart,
            wireHex,
            pubkey: null,
            signature: null,
            multisig: {
              threshold,
              keyCount,
              sigCount,
              cosigners,
              signatures: rawSigs
            }
          });

          segments.push({
            kind: 'auth',
            label: `Auth #${i} ${threshold}-of-${keyCount} Multisig (${entryEnd - entryStart} B)`,
            start: entryStart,
            end: entryEnd,
            bytes: entryEnd - entryStart,
            hex: wireHex
          });
        } else {
          throw new Error(`Unsupported TxAuth tag 0x${tag.toString(16).padStart(2, '0')}`);
        }
      }
    }

    const trailingBytes = dec.remaining();
    if (trailingBytes > 0) {
      throw new Error(`Trailing bytes after canonical transaction decode (${trailingBytes} B)`);
    }

    // 4. Cross-link inputs <-> auth entries by (addr_version, addr_hash)
    const authByKey = new Map();
    for (const entry of auth) {
      authByKey.set(`${entry.addr_version}:${entry.addr_hash}`, entry);
    }

    let resolvedInputKeyCount = 0;
    const uniqueSpentKeys = new Set();

    for (const inp of inputs) {
      if (inp.addr_version && inp.addr_hash) {
        resolvedInputKeyCount += 1;
        const key = `${inp.addr_version}:${inp.addr_hash}`;
        uniqueSpentKeys.add(key);
        const matchedAuth = authByKey.get(key) ?? null;
        if (matchedAuth) {
          inp.authIndex = matchedAuth.index;
          matchedAuth.authorizedInputIndices.push(inp.index);
          inp.spendingCondition = matchedAuth.spendingCondition;
        } else {
          inp.spendingCondition = describeSpendingCondition(inp.addr_version);
        }
      } else if (auth.length === 1 && inputs.length >= 1) {
        // When a single auth entry authorizes all inputs and prevout metadata wasn't provided.
        const only = auth[0];
        inp.authIndex = only.index;
        only.authorizedInputIndices.push(inp.index);
        inp.spendingCondition = only.spendingCondition;
      }
    }

    let authMatchesInputs = null;
    if (!isCoinbase && resolvedInputKeyCount === inputs.length && inputs.length > 0) {
      authMatchesInputs =
        auth.length === uniqueSpentKeys.size &&
        auth.every((a) => uniqueSpentKeys.has(`${a.addr_version}:${a.addr_hash}`));
      for (const a of auth) {
        a.matchesSpentUtxo = uniqueSpentKeys.has(`${a.addr_version}:${a.addr_hash}`);
      }
    }

    // 5. Recompute txid, wtxid, and optional reorg-safe sighash
    const computedTxid = blake3DomainHex('scruple-txid-v1', bodySlice);
    const computedWtxid = blake3DomainHex('scruple-wtxid-v1', bytes);
    const sighash = isCoinbase ? null : computeSighashHex(computedTxid, inputs);

    // 6. Canonical sorting & consensus invariant checks
    let inputsCanonicalSorted = true;
    for (let i = 1; i < inputs.length; i += 1) {
      if (compareOutPoints(inputs[i - 1], inputs[i]) >= 0) {
        inputsCanonicalSorted = false;
        break;
      }
    }

    let outputsCanonicalSorted = true;
    for (let i = 1; i < outputs.length; i += 1) {
      if (compareOutputs(outputs[i - 1], outputs[i]) > 0) {
        outputsCanonicalSorted = false;
        break;
      }
    }

    let authCanonicalSorted = true;
    for (let i = 1; i < auth.length; i += 1) {
      if (compareAuthKey(auth[i - 1], auth[i]) >= 0) {
        authCanonicalSorted = false;
        break;
      }
    }

    // 7. Byte anatomy & efficiency stats
    const totalBytes = bytes.length;
    const headerBytes = headerEnd - flagStart;
    const inputsBytes = isCoinbase ? 0 : inputsEnd - inputsStart;
    const outputsBytes = outputsEnd - outputsStart;
    const authBytes = isCoinbase ? 0 : totalBytes - authStart;
    const bodyBytes = bodyEnd;

    // Signature deduplication savings (when multiple inputs share the same auth entry)
    let dedupEliminatedAuths = 0;
    let dedupSavedBytes = 0;
    for (const a of auth) {
      const count = a.authorizedInputIndices.length;
      if (count > 1) {
        dedupEliminatedAuths += count - 1;
        dedupSavedBytes += (count - 1) * a.wireBytes;
      }
    }

    // Compact OutPoint savings vs traditional 36-byte (txid[32] + vout[4]) outpoints
    const legacyOutpointBytes = inputs.length * 36;
    const outpointSavedBytes = Math.max(0, legacyOutpointBytes - inputsBytes);

    // Total signature count across single-key + multisig entries
    const totalSignatures = auth.reduce(
      (sum, a) => sum + (a.kind === 'multisig' ? a.multisig.sigCount : 1),
      0
    );
    const totalPubkeys = auth.reduce(
      (sum, a) => sum + (a.kind === 'multisig' ? a.multisig.keyCount : 1),
      0
    );
    const hasMultisigAuth = auth.some((a) => a.kind === 'multisig');
    const hasMultisigOutput = outputs.some((o) => o.addr_version === 2);

    // Strip internal BigInt sort keys before returning JSON-serializable object
    const cleanInputs = inputs.map(({ heightBig: _hb, ...rest }) => rest);
    const cleanOutputs = outputs.map(({ amountBig: _ab, ...rest }) => rest);

    return {
      flag,
      flagHex: `0x${flag.toString(16).padStart(2, '0')}`,
      type: isCoinbase ? 'coinbase' : 'spend',
      isCoinbase,
      coinbaseHeight,
      txid: computedTxid,
      wtxid: computedWtxid,
      sighash,
      bodyHex: bytesToHex(bodySlice),
      authHex: isCoinbase ? '' : bytesToHex(bytes.subarray(authStart)),
      anatomy: {
        totalBytes,
        bodyBytes,
        headerBytes,
        inputsBytes,
        outputsBytes,
        authBytes,
        headerPct: totalBytes > 0 ? (headerBytes / totalBytes) * 100 : 0,
        inputsPct: totalBytes > 0 ? (inputsBytes / totalBytes) * 100 : 0,
        outputsPct: totalBytes > 0 ? (outputsBytes / totalBytes) * 100 : 0,
        authPct: totalBytes > 0 ? (authBytes / totalBytes) * 100 : 0,
        dedupEliminatedAuths,
        dedupSavedBytes,
        legacyOutpointBytes,
        outpointSavedBytes,
        totalSignatures,
        totalPubkeys,
        hasMultisigAuth,
        hasMultisigOutput
      },
      inputs: cleanInputs,
      outputs: cleanOutputs,
      auth,
      checks: {
        txidMatches: expectedTxid ? computedTxid === expectedTxid : true,
        wtxidMatches: expectedWtxid ? computedWtxid === expectedWtxid : true,
        inputsCanonicalSorted,
        outputsCanonicalSorted,
        authCanonicalSorted,
        authMatchesInputs,
        multisigOrderingValid: hasMultisigAuth ? multisigOrderingValid : null,
        sizeWithinConsensusCap: totalBytes <= MAX_TX_BYTES,
        standardOutputCount: outputs.length <= MAX_STANDARD_TX_OUTPUTS,
        allOutputsMeetDustPolicy: outputs.every((o) => o.meetsDustPolicy),
        canonicalWireEof: true
      },
      segments
    };
  } catch {
    return null;
  }
}

/**
 * Extract the exact raw hex of transaction `txIndex` from a serialized Scruple block hex.
 * Used as a fallback when looking up a confirmed tx without `--txindex`.
 */
export function extractTxHexFromBlockHex(blockHex, txIndex) {
  const bytes = hexToBytes(blockHex);
  if (!bytes || bytes.length < 86 || !Number.isInteger(txIndex) || txIndex < 0) return null;
  try {
    const dec = new Decoder(bytes);
    // Skip fixed 85-byte block header
    dec.readExact(85);
    const txCount = dec.readVarintNumber(10_000);
    if (txIndex >= txCount) return null;

    for (let idx = 0; idx <= txIndex; idx += 1) {
      const start = dec.pos;
      const flag = dec.readU8();
      if (flag === 1) {
        dec.readVarintBigInt();
      } else if (flag === 0) {
        const inLen = dec.readVarintNumber(MAX_TX_IO);
        for (let i = 0; i < inLen; i += 1) {
          dec.readVarintBigInt();
          dec.readVarintNumber(0xffff_ffff);
          dec.readVarintNumber(0xffff_ffff);
        }
      } else {
        return null;
      }

      const outLen = dec.readVarintNumber(MAX_TX_IO);
      for (let i = 0; i < outLen; i += 1) {
        dec.readU8();
        dec.readExact(HASH_LEN);
        dec.readVarintBigInt();
      }

      if (flag === 0) {
        const authLen = dec.readVarintNumber(MAX_TX_IO);
        for (let i = 0; i < authLen; i += 1) {
          const tag = dec.readU8();
          if (tag === 1) {
            dec.readExact(PK_LEN + SIG_LEN);
          } else if (tag === 2) {
            const threshold = dec.readU8();
            const n = dec.readU8();
            dec.readExact(n * PK_LEN);
            const m = dec.readU8();
            if (m !== threshold) return null;
            dec.readExact(m * (1 + SIG_LEN));
          } else {
            return null;
          }
        }
      }

      if (idx === txIndex) {
        return bytesToHex(bytes.subarray(start, dec.pos));
      }
    }
    return null;
  } catch {
    return null;
  }
}
