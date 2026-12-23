/**
 * AES for key sizes Web Crypto lacks (Chrome has no AES-192).
 *
 * crypto-js supplies the block cipher. CTR and GCM are built on it here,
 * because its CTR counts in 32 bits only and it has no GCM.
 */

import CryptoJS from "crypto-js";
import type { Bytes } from "./bytes";

const BLOCK = 16;
const TAG = 16;

type WordArray = CryptoJS.lib.WordArray;

function toWords(bytes: Bytes): WordArray {
  const words: number[] = [];
  bytes.forEach((byte, i) => {
    words[i >> 2] = (words[i >> 2] ?? 0) | (byte << (24 - (i % 4) * 8));
  });
  return CryptoJS.lib.WordArray.create(words, bytes.length);
}

function fromWords({ words, sigBytes }: WordArray): Bytes {
  return new Uint8Array(Math.max(0, sigBytes)).map((_, i) => words[i >> 2] >>> (24 - (i % 4) * 8));
}

function encryptBlocks(key: WordArray, blocks: Bytes): Bytes {
  const { ciphertext } = CryptoJS.AES.encrypt(toWords(blocks), key, {
    mode: CryptoJS.mode.ECB,
    padding: CryptoJS.pad.NoPadding,
  });
  return fromWords(ciphertext);
}

/** XOR with a key stream. `bits` is how much of the counter block counts up. */
function counterMode(key: WordArray, counter: Bytes, bits: 32 | 128, data: Bytes): Bytes {
  const blocks = new Uint8Array(Math.ceil(data.length / BLOCK) * BLOCK);
  const current = counter.slice();
  for (let offset = 0; offset < blocks.length; offset += BLOCK) {
    blocks.set(current, offset);
    for (let i = BLOCK - 1; i >= BLOCK - bits / 8; i--) {
      current[i]++;
      if (current[i] !== 0) break;
    }
  }
  const stream = encryptBlocks(key, blocks);
  return data.map((byte, i) => byte ^ stream[i]);
}

function toBigInt(bytes: Bytes): bigint {
  return bytes.reduce((value, byte) => (value << 8n) | BigInt(byte), 0n);
}

function fromBigInt(value: bigint): Bytes {
  return new Uint8Array(BLOCK).map((_, i) => Number((value >> BigInt(8 * (BLOCK - 1 - i))) & 0xffn));
}

/** GHASH from NIST SP 800-38D, without additional data */
function ghash(hashKey: bigint, data: Bytes): bigint {
  // hashKey times x^i, one entry per bit of a block
  const powers: bigint[] = [];
  for (let i = 0, value = hashKey; i < 128; i++) {
    powers.push(value);
    value = value & 1n ? (value >> 1n) ^ (0xe1n << 120n) : value >> 1n;
  }
  const padded = new Uint8Array(Math.ceil(data.length / BLOCK) * BLOCK + BLOCK);
  padded.set(data);
  new DataView(padded.buffer).setBigUint64(padded.length - 8, BigInt(data.length) * 8n);

  let state = new Uint8Array(BLOCK);
  let result = 0n;
  for (let offset = 0; offset < padded.length; offset += BLOCK) {
    state = state.map((byte, i) => byte ^ padded[offset + i]);
    result = 0n;
    state.forEach((byte, i) => {
      for (let bit = 0; bit < 8; bit++) if (byte & (0x80 >> bit)) result ^= powers[i * 8 + bit];
    });
    state = fromBigInt(result);
  }
  return result;
}

function gcm(usage: "encrypt" | "decrypt", key: WordArray, iv: Bytes, data: Bytes): Bytes {
  const hashKey = toBigInt(encryptBlocks(key, new Uint8Array(BLOCK)));
  let first = new Uint8Array(BLOCK);
  if (iv.length === 12) {
    first.set(iv);
    first[BLOCK - 1] = 1;
  } else {
    first = fromBigInt(ghash(hashKey, iv));
  }
  const counter = first.slice();
  const view = new DataView(counter.buffer);
  view.setUint32(12, view.getUint32(12) + 1);

  const tagFor = (ciphertext: Bytes) =>
    fromBigInt(ghash(hashKey, ciphertext) ^ toBigInt(encryptBlocks(key, first)));

  if (usage === "encrypt") {
    const ciphertext = counterMode(key, counter, 32, data);
    const output = new Uint8Array(ciphertext.length + TAG);
    output.set(ciphertext);
    output.set(tagFor(ciphertext), ciphertext.length);
    return output;
  }
  if (data.length < TAG) throw new Error("The data is too short");
  const ciphertext = data.slice(0, -TAG);
  const tag = data.slice(-TAG);
  const difference = tagFor(ciphertext).reduce((all, byte, i) => all | (byte ^ tag[i]), 0);
  if (difference !== 0) throw new Error("The tag does not match");
  return counterMode(key, counter, 32, ciphertext);
}

function cbc(usage: "encrypt" | "decrypt", key: WordArray, iv: Bytes, data: Bytes): Bytes {
  const options = { iv: toWords(iv), mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.NoPadding };
  if (usage === "encrypt") {
    const padding = BLOCK - (data.length % BLOCK);
    const padded = new Uint8Array(data.length + padding).fill(padding);
    padded.set(data);
    return fromWords(CryptoJS.AES.encrypt(toWords(padded), key, options).ciphertext);
  }
  if (data.length === 0 || data.length % BLOCK !== 0) throw new Error("The data has an incomplete block");
  const ciphertext = CryptoJS.lib.CipherParams.create({ ciphertext: toWords(data) });
  const padded = fromWords(CryptoJS.AES.decrypt(ciphertext, key, options));
  const padding = padded[padded.length - 1];
  // crypto-js does not check the padding, which is what reveals a wrong key
  if (padding < 1 || padding > BLOCK || padded.slice(-padding).some((byte) => byte !== padding)) {
    throw new Error("The padding is wrong");
  }
  return padded.slice(0, -padding);
}

export function aesFallback(mode: string, usage: "encrypt" | "decrypt", key: Bytes, iv: Bytes, data: Bytes): Bytes {
  const words = toWords(key);
  if (mode === "CBC") return cbc(usage, words, iv, data);
  if (mode === "CTR") return counterMode(words, iv, 128, data);
  return gcm(usage, words, iv, data);
}
