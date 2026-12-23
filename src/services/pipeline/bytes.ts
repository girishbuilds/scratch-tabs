/**
 * Byte helpers for pipeline operations.
 *
 * Steps exchange strings, and a string alone cannot say whether "ÿ" means the
 * character U+00FF or the byte 0xFF. Operations that produce bytes therefore
 * also report them through the context, and the executor hands them to the next
 * step as `context.inputBytes`. Text operations can ignore all of this.
 */

import type { ExecutionContext } from "./types";

/** Bytes in a plain ArrayBuffer, which is what Web Crypto and streams accept. */
export type Bytes = Uint8Array<ArrayBuffer>;

type ByteContext = Pick<ExecutionContext, "inputBytes" | "setOutputBytes">;

/** One character per byte (U+0000 to U+00FF). */
export function bytesToLatin1(bytes: Bytes): string {
  const CHUNK = 0x8000;
  let output = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    output += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return output;
}

/** Inverse of bytesToLatin1. Returns null when a character is above U+00FF. */
export function latin1ToBytes(text: string): Bytes | null {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 0xff) return null;
    bytes[i] = code;
  }
  return bytes;
}

export function utf8ToBytes(text: string): Bytes {
  // Copied so the result belongs to this realm (jsdom's TextEncoder does not)
  return Uint8Array.from(new TextEncoder().encode(text));
}

/** Decode as UTF-8 (keeping any byte order mark), or null if it is not valid. */
export function decodeUtf8(bytes: Bytes): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Readable form of the bytes: UTF-8 text if valid, otherwise Latin-1. */
export function bytesToText(bytes: Bytes): string {
  return decodeUtf8(bytes) ?? bytesToLatin1(bytes);
}

/** Bytes of a step's input: those of the previous step, or the text as UTF-8. */
export function inputToBytes(input: string, context?: ByteContext): Bytes {
  return context?.inputBytes ?? utf8ToBytes(input);
}

/** Like inputToBytes, for input the user says is raw bytes, one per character. */
export function rawInputToBytes(input: string, context?: ByteContext): Bytes {
  if (context?.inputBytes) return context.inputBytes;
  const bytes = latin1ToBytes(input);
  if (!bytes) throw new Error("Input is not raw binary data");
  return bytes;
}

/** Return bytes from an operation, keeping them exact for the next step. */
export function bytesToOutput(bytes: Bytes, context?: ByteContext): string {
  context?.setOutputBytes?.(bytes);
  return bytesToText(bytes);
}

export function bytesToHex(bytes: Bytes): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Parse hex, ignoring whitespace, ":" "," "-" separators and 0x prefixes. */
export function hexToBytes(hex: string): Bytes {
  const clean = hex.replace(/0x/gi, "").replace(/[\s:,-]/g, "");
  if (!/^[0-9a-f]*$/i.test(clean)) throw new Error("Invalid hex: only 0-9 and A-F are allowed");
  if (clean.length % 2 !== 0) throw new Error("Invalid hex: odd number of digits");
  return Uint8Array.from({ length: clean.length / 2 }, (_, i) =>
    parseInt(clean.slice(i * 2, i * 2 + 2), 16),
  );
}

export function bytesToBase64(bytes: Bytes): string {
  return btoa(bytesToLatin1(bytes));
}

/** Accepts standard and URL-safe Base64, with or without padding. */
export function base64ToBytes(base64: string): Bytes {
  const clean = base64.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  try {
    return latin1ToBytes(atob(clean.padEnd(Math.ceil(clean.length / 4) * 4, "=")))!;
  } catch {
    throw new Error("Invalid Base64 input");
  }
}

/** Options for operations that accept bytes written out as text. */
export const BINARY_INPUT_OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "hex", label: "Hexadecimal" },
  { value: "base64", label: "Base64" },
  { value: "raw", label: "Raw Text" },
];

/**
 * Read binary input. "auto" uses the previous step's bytes when there are any,
 * then tries hex, then Base64.
 */
export function readBinaryInput(input: string, format: unknown, context?: ByteContext): Bytes {
  switch (format) {
    case "hex":
      return hexToBytes(input);
    case "base64":
      return base64ToBytes(input);
    case "raw":
      return inputToBytes(input, context);
  }
  if (context?.inputBytes) return context.inputBytes;
  const compact = input.replace(/0x/gi, "").replace(/[\s:,]/g, "");
  if (compact.length % 2 === 0 && /^[0-9a-f]+$/i.test(compact)) return hexToBytes(compact);
  try {
    return base64ToBytes(input);
  } catch {
    throw new Error("Input is neither hex nor Base64. Choose an input format.");
  }
}
