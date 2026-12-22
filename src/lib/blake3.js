/**
 * Dependency-free, spec-compliant BLAKE3-256 implementation (safe for Node & browser).
 *
 * Used to verify Scruple consensus hashes directly from raw transaction bytes:
 * - `scruple-txid-v1` (non-malleable txid over unsigned body)
 * - `scruple-wtxid-v1` (witness txid over full serialized tx)
 * - `scruple-addr-v1` (83 B SQIsign L1 pubkey -> 32 B v1 address hash)
 * - `scruple-addr-v2` (M || N || pk_0..pk_{N-1} -> 32 B v2 multisig address hash)
 * - `scruple-sighash-v1` (reorg-safe signature digest)
 */

const OUT_LEN = 32;
const BLOCK_LEN = 64;
const CHUNK_LEN = 1024;

const CHUNK_START = 1 << 0;
const CHUNK_END = 1 << 1;
const PARENT = 1 << 2;
const ROOT = 1 << 3;

const IV = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
]);

const MSG_PERMUTATION = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8];

function rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}

function g(state, a, b, c, d, mx, my) {
  state[a] = (state[a] + state[b] + mx) | 0;
  state[d] = rotr(state[d] ^ state[a], 16);
  state[c] = (state[c] + state[d]) | 0;
  state[b] = rotr(state[b] ^ state[c], 12);
  state[a] = (state[a] + state[b] + my) | 0;
  state[d] = rotr(state[d] ^ state[a], 8);
  state[c] = (state[c] + state[d]) | 0;
  state[b] = rotr(state[b] ^ state[c], 7);
}

function round(state, m) {
  // Columns
  g(state, 0, 4, 8, 12, m[0], m[1]);
  g(state, 1, 5, 9, 13, m[2], m[3]);
  g(state, 2, 6, 10, 14, m[4], m[5]);
  g(state, 3, 7, 11, 15, m[6], m[7]);
  // Diagonals
  g(state, 0, 5, 10, 15, m[8], m[9]);
  g(state, 1, 6, 11, 12, m[10], m[11]);
  g(state, 2, 7, 8, 13, m[12], m[13]);
  g(state, 3, 4, 9, 14, m[14], m[15]);
}

function permute(m) {
  const next = new Uint32Array(16);
  for (let i = 0; i < 16; i += 1) {
    next[i] = m[MSG_PERMUTATION[i]];
  }
  return next;
}

function compress(cv, blockWords, counter, blockLen, flags) {
  const state = new Uint32Array(16);
  state[0] = cv[0];
  state[1] = cv[1];
  state[2] = cv[2];
  state[3] = cv[3];
  state[4] = cv[4];
  state[5] = cv[5];
  state[6] = cv[6];
  state[7] = cv[7];
  state[8] = IV[0];
  state[9] = IV[1];
  state[10] = IV[2];
  state[11] = IV[3];
  state[12] = counter >>> 0;
  state[13] = Math.floor(counter / 0x100000000) >>> 0;
  state[14] = blockLen >>> 0;
  state[15] = flags >>> 0;

  let m = new Uint32Array(blockWords);
  round(state, m); // 1
  m = permute(m);
  round(state, m); // 2
  m = permute(m);
  round(state, m); // 3
  m = permute(m);
  round(state, m); // 4
  m = permute(m);
  round(state, m); // 5
  m = permute(m);
  round(state, m); // 6
  m = permute(m);
  round(state, m); // 7

  for (let i = 0; i < 8; i += 1) {
    state[i] ^= state[i + 8];
    state[i + 8] ^= cv[i];
  }
  return state;
}

function wordsFromLittleEndianBytes(bytes, offset = 0, len = bytes.length - offset) {
  const words = new Uint32Array(16);
  const view = new Uint8Array(64);
  view.set(bytes.subarray(offset, offset + Math.min(64, len)));
  for (let i = 0; i < 16; i += 1) {
    const j = i * 4;
    words[i] = (view[j] | (view[j + 1] << 8) | (view[j + 2] << 16) | (view[j + 3] << 24)) >>> 0;
  }
  return words;
}

function first8Words(state) {
  return new Uint32Array(state.subarray(0, 8));
}

function outputChainingValue(output) {
  return first8Words(
    compress(
      output.inputCv,
      output.blockWords,
      output.counter,
      output.blockLen,
      output.flags
    )
  );
}

function outputRootBytes(output, outLen = OUT_LEN) {
  const out = new Uint8Array(outLen);
  let offset = 0;
  let blockCounter = 0;
  while (offset < outLen) {
    const words = compress(
      output.inputCv,
      output.blockWords,
      blockCounter,
      output.blockLen,
      output.flags | ROOT
    );
    for (let i = 0; i < 16 && offset < outLen; i += 1) {
      const w = words[i];
      if (offset < outLen) out[offset++] = w & 0xff;
      if (offset < outLen) out[offset++] = (w >>> 8) & 0xff;
      if (offset < outLen) out[offset++] = (w >>> 16) & 0xff;
      if (offset < outLen) out[offset++] = (w >>> 24) & 0xff;
    }
    blockCounter += 1;
  }
  return out;
}

function parentOutput(leftCv, rightCv, keyWords, flags) {
  const blockWords = new Uint32Array(16);
  blockWords.set(leftCv, 0);
  blockWords.set(rightCv, 8);
  return {
    inputCv: keyWords,
    blockWords,
    counter: 0,
    blockLen: BLOCK_LEN,
    flags: PARENT | flags
  };
}

class ChunkState {
  constructor(keyWords, chunkCounter, flags) {
    this.cv = new Uint32Array(keyWords);
    this.chunkCounter = chunkCounter;
    this.block = new Uint8Array(BLOCK_LEN);
    this.blockLen = 0;
    this.blocksCompressed = 0;
    this.flags = flags;
  }

  len() {
    return BLOCK_LEN * this.blocksCompressed + this.blockLen;
  }

  startFlag() {
    return this.blocksCompressed === 0 ? CHUNK_START : 0;
  }

  update(input) {
    let offset = 0;
    while (offset < input.length) {
      if (this.blockLen === BLOCK_LEN) {
        const blockWords = wordsFromLittleEndianBytes(this.block, 0, BLOCK_LEN);
        this.cv = first8Words(
          compress(
            this.cv,
            blockWords,
            this.chunkCounter,
            BLOCK_LEN,
            this.flags | this.startFlag()
          )
        );
        this.blocksCompressed += 1;
        this.block.fill(0);
        this.blockLen = 0;
      }
      const want = BLOCK_LEN - this.blockLen;
      const take = Math.min(want, input.length - offset);
      this.block.set(input.subarray(offset, offset + take), this.blockLen);
      this.blockLen += take;
      offset += take;
    }
  }

  output() {
    return {
      inputCv: this.cv,
      blockWords: wordsFromLittleEndianBytes(this.block, 0, this.blockLen),
      counter: this.chunkCounter,
      blockLen: this.blockLen,
      flags: this.flags | this.startFlag() | CHUNK_END
    };
  }
}

const textEncoder = new TextEncoder();

function toUint8Array(data) {
  if (data instanceof Uint8Array) return data;
  if (typeof data === 'string') return textEncoder.encode(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (Array.isArray(data)) return Uint8Array.from(data);
  throw new TypeError('Expected Uint8Array, string, or byte array.');
}

/** Compute raw 32-byte BLAKE3-256 hash of `input` (or concatenated chunks). */
export function blake3(...inputs) {
  let chunkState = new ChunkState(IV, 0, 0);
  const cvStack = [];

  function addChunkCv(newCv, totalChunks) {
    let cv = newCv;
    let t = totalChunks;
    while ((t & 1) === 0) {
      const leftCv = cvStack.pop();
      cv = outputChainingValue(parentOutput(leftCv, cv, IV, 0));
      t = Math.floor(t / 2);
    }
    cvStack.push(cv);
  }

  for (const part of inputs) {
    const bytes = toUint8Array(part);
    let offset = 0;
    while (offset < bytes.length) {
      if (chunkState.len() === CHUNK_LEN) {
        const chunkCv = outputChainingValue(chunkState.output());
        const totalChunks = chunkState.chunkCounter + 1;
        addChunkCv(chunkCv, totalChunks);
        chunkState = new ChunkState(IV, totalChunks, 0);
      }
      const want = CHUNK_LEN - chunkState.len();
      const take = Math.min(want, bytes.length - offset);
      chunkState.update(bytes.subarray(offset, offset + take));
      offset += take;
    }
  }

  let output = chunkState.output();
  for (let i = cvStack.length - 1; i >= 0; i -= 1) {
    output = parentOutput(cvStack[i], outputChainingValue(output), IV, 0);
  }
  return outputRootBytes(output, OUT_LEN);
}

/** Convert a Uint8Array to lowercase hex. */
export function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/** Compute lowercase 64-char hex BLAKE3-256 hash. */
export function blake3Hex(...inputs) {
  return bytesToHex(blake3(...inputs));
}

/**
 * Domain-separated BLAKE3-256 matching Scruple's `blake3_domain(domain, data)`:
 * `BLAKE3(domain_ascii_bytes || data_bytes)`.
 */
export function blake3Domain(domain, ...dataParts) {
  return blake3(domain, ...dataParts);
}

/** Domain-separated BLAKE3-256 returned as 64-character lowercase hex. */
export function blake3DomainHex(domain, ...dataParts) {
  return bytesToHex(blake3Domain(domain, ...dataParts));
}
