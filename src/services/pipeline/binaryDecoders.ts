/**
 * Decoders for binary message formats: MessagePack, CBOR and schemaless
 * Protobuf. They return plain values; toJsonText writes those as JSON.
 */

import { type Bytes, bytesToHex, decodeUtf8 } from "./bytes";

const MAX_DEPTH = 100;

class Reader {
  private readonly view: DataView;
  offset = 0;

  constructor(
    readonly bytes: Bytes,
    private readonly format: string,
  ) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get done(): boolean {
    return this.offset >= this.bytes.length;
  }

  fail(message: string): never {
    throw new Error(`Invalid ${this.format} at byte ${this.offset}: ${message}`);
  }

  private advance(size: number): number {
    const start = this.offset;
    if (size > this.bytes.length - start) this.fail("the data ends too early");
    this.offset += size;
    return start;
  }

  take(size: number): Bytes {
    const start = this.advance(size);
    return this.bytes.slice(start, start + size);
  }

  byte(): number {
    return this.bytes[this.advance(1)];
  }

  uint(size: number): number | bigint {
    if (size === 8) return simplify(this.view.getBigUint64(this.advance(8)));
    const at = this.advance(size);
    return size === 1 ? this.view.getUint8(at) : size === 2 ? this.view.getUint16(at) : this.view.getUint32(at);
  }

  int(size: number): number | bigint {
    if (size === 8) return simplify(this.view.getBigInt64(this.advance(8)));
    const at = this.advance(size);
    return size === 1 ? this.view.getInt8(at) : size === 2 ? this.view.getInt16(at) : this.view.getInt32(at);
  }

  float(size: number): number {
    const at = this.advance(size);
    if (size === 4) return this.view.getFloat32(at);
    if (size === 8) return this.view.getFloat64(at);
    // Half precision
    const half = this.view.getUint16(at);
    const sign = half & 0x8000 ? -1 : 1;
    const exponent = (half >> 10) & 0x1f;
    const fraction = half & 0x3ff;
    if (exponent === 0x1f) return fraction ? NaN : sign * Infinity;
    return exponent === 0
      ? sign * fraction * 2 ** -24
      : sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
  }

  text(size: number): string {
    const text = decodeUtf8(this.take(size));
    return text ?? this.fail("a string is not valid UTF-8");
  }
}

/** Use a number where it is exact, and a bigint otherwise. */
function simplify(value: bigint): number | bigint {
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : value;
}

function hexValue(bytes: Bytes): string {
  return `0x${bytesToHex(bytes)}`;
}

function jsonReady(value: unknown): unknown {
  // JSON has no integers this large or non-finite numbers, so write them as text
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  if (value instanceof Uint8Array) return hexValue(value as Bytes);
  if (Array.isArray(value)) return value.map(jsonReady);
  if (value instanceof Map) {
    return Object.fromEntries(
      [...value].map(([key, item]) => {
        const readable = jsonReady(key);
        return [typeof readable === "string" ? readable : JSON.stringify(readable), jsonReady(item)];
      }),
    );
  }
  return value ?? null;
}

export function toJsonText(value: unknown, indent: number): string {
  return JSON.stringify(jsonReady(value), null, indent);
}

/** Decode every value in the data: one value alone, or a list of several. */
function readAll(reader: Reader, readValue: (depth: number) => unknown): unknown {
  const values: unknown[] = [];
  do values.push(readValue(0));
  while (!reader.done);
  return values.length === 1 ? values[0] : values;
}

// ─── MessagePack ─────────────────────────────────────────────────────────────

export function decodeMessagePack(bytes: Bytes): unknown {
  const reader = new Reader(bytes, "MessagePack");

  const array = (size: number, depth: number) => {
    const items: unknown[] = [];
    for (let i = 0; i < size; i++) items.push(read(depth + 1));
    return items;
  };
  const map = (size: number, depth: number) => {
    const entries = new Map<unknown, unknown>();
    for (let i = 0; i < size; i++) entries.set(read(depth + 1), read(depth + 1));
    return entries;
  };
  const extension = (size: number) => {
    const type = Number(reader.int(1));
    const data = reader.take(size);
    if (type !== -1) return new Map<unknown, unknown>([["extension", type], ["data", data]]);

    // Timestamp: seconds, with optional nanoseconds
    const view = new DataView(data.buffer);
    let seconds: number;
    let nanoseconds = 0;
    if (size === 4) seconds = view.getUint32(0);
    else if (size === 8) {
      nanoseconds = view.getUint32(0) >>> 2;
      seconds = (view.getUint32(0) & 3) * 2 ** 32 + view.getUint32(4);
    } else if (size === 12) {
      nanoseconds = view.getUint32(0);
      seconds = Number(view.getBigInt64(4));
    } else return reader.fail("bad timestamp length");
    const date = new Date(seconds * 1000 + Math.floor(nanoseconds / 1e6));
    return Number.isNaN(date.getTime()) ? reader.fail("timestamp out of range") : date.toISOString();
  };

  function read(depth: number): unknown {
    if (depth > MAX_DEPTH) reader.fail("nested too deeply");
    const tag = reader.byte();
    if (tag <= 0x7f) return tag;
    if (tag <= 0x8f) return map(tag & 0x0f, depth);
    if (tag <= 0x9f) return array(tag & 0x0f, depth);
    if (tag <= 0xbf) return reader.text(tag & 0x1f);
    if (tag >= 0xe0) return tag - 0x100;
    switch (tag) {
      case 0xc0: return null;
      case 0xc2: return false;
      case 0xc3: return true;
      case 0xc4: case 0xc5: case 0xc6: return reader.take(Number(reader.uint(1 << (tag - 0xc4))));
      case 0xc7: case 0xc8: case 0xc9: return extension(Number(reader.uint(1 << (tag - 0xc7))));
      case 0xca: return reader.float(4);
      case 0xcb: return reader.float(8);
      case 0xcc: case 0xcd: case 0xce: case 0xcf: return reader.uint(1 << (tag - 0xcc));
      case 0xd0: case 0xd1: case 0xd2: case 0xd3: return reader.int(1 << (tag - 0xd0));
      case 0xd4: case 0xd5: case 0xd6: case 0xd7: case 0xd8: return extension(1 << (tag - 0xd4));
      case 0xd9: case 0xda: case 0xdb: return reader.text(Number(reader.uint(1 << (tag - 0xd9))));
      case 0xdc: case 0xdd: return array(Number(reader.uint(tag === 0xdc ? 2 : 4)), depth);
      case 0xde: case 0xdf: return map(Number(reader.uint(tag === 0xde ? 2 : 4)), depth);
      default: return reader.fail(`unknown type 0x${tag.toString(16)}`);
    }
  }

  return readAll(reader, read);
}

// ─── CBOR (RFC 8949) ─────────────────────────────────────────────────────────

const CBOR_BREAK = Symbol("break");

export function decodeCbor(bytes: Bytes): unknown {
  const reader = new Reader(bytes, "CBOR");

  /** Length or value that follows the initial byte; null means indefinite. */
  function readArgument(info: number): number | bigint | null {
    if (info < 24) return info;
    if (info <= 27) return reader.uint(1 << (info - 24));
    return info === 31 ? null : reader.fail("reserved length");
  }

  function readItem(depth: number): unknown {
    const value = read(depth + 1);
    return value === CBOR_BREAK ? reader.fail("unexpected end marker") : value;
  }

  function readChunks(major: number, depth: number): unknown {
    const chunks: unknown[] = [];
    for (;;) {
      const next = reader.bytes[reader.offset];
      if (next === 0xff) {
        reader.byte();
        break;
      }
      if (next === undefined) reader.fail("the data ends too early");
      if (next >> 5 !== major) reader.fail("a string part has the wrong type");
      chunks.push(readItem(depth));
    }
    if (major === 3) return chunks.join("");
    return Uint8Array.from((chunks as Bytes[]).flatMap((chunk) => [...chunk]));
  }

  function read(depth: number): unknown {
    if (depth > MAX_DEPTH) reader.fail("nested too deeply");
    const initial = reader.byte();
    const major = initial >> 5;
    const info = initial & 0x1f;

    if (major === 7) {
      switch (info) {
        case 20: return false;
        case 21: return true;
        case 22: case 23: return null;
        case 24: return `simple(${reader.byte()})`;
        case 25: return reader.float(2);
        case 26: return reader.float(4);
        case 27: return reader.float(8);
        case 31: return CBOR_BREAK;
        default: return info < 20 ? `simple(${info})` : reader.fail("reserved value");
      }
    }

    const argument = readArgument(info);
    const size = argument === null ? Infinity : Number(argument);
    switch (major) {
      case 0: return argument ?? reader.fail("an integer has no value");
      case 1: return argument === null ? reader.fail("an integer has no value") : simplify(-1n - BigInt(argument));
      case 2: return argument === null ? readChunks(2, depth) : reader.take(size);
      case 3: return argument === null ? readChunks(3, depth) : reader.text(size);
      case 4: {
        const items: unknown[] = [];
        while (items.length < size) {
          const item = read(depth + 1);
          if (item === CBOR_BREAK) {
            if (argument === null) break;
            reader.fail("unexpected end marker");
          }
          items.push(item);
        }
        return items;
      }
      case 5: {
        const entries = new Map<unknown, unknown>();
        for (let i = 0; i < size; i++) {
          const key = read(depth + 1);
          if (key === CBOR_BREAK) {
            if (argument === null) break;
            reader.fail("unexpected end marker");
          }
          entries.set(key, readItem(depth));
        }
        return entries;
      }
      default: {
        // Tags: read the ones JSON can express, and label the rest
        const value = readItem(depth);
        if (argument === 0 || argument === 55799) return value;
        if (argument === 1 && typeof value === "number") {
          const date = new Date(value * 1000);
          if (!Number.isNaN(date.getTime())) return date.toISOString();
        }
        if ((argument === 2 || argument === 3) && value instanceof Uint8Array) {
          const magnitude = BigInt(value.length ? hexValue(value as Bytes) : 0);
          return simplify(argument === 2 ? magnitude : -1n - magnitude);
        }
        return new Map<unknown, unknown>([["tag", argument], ["value", value]]);
      }
    }
  }

  return readAll(reader, () => readItem(0));
}

// ─── Protobuf without a schema ───────────────────────────────────────────────

/**
 * The wire format does not say whether a length-delimited field is text, bytes
 * or a nested message, so this guesses: printable text first, then a message
 * that parses to the end, then bytes.
 */
export function decodeProtobuf(bytes: Bytes): unknown {
  return readProtobufMessage(new Reader(bytes, "Protobuf"), 0);
}

function readVarint(reader: Reader): bigint {
  let value = 0n;
  for (let shift = 0n; shift < 70n; shift += 7n) {
    const byte = reader.byte();
    value |= BigInt(byte & 0x7f) << shift;
    if (byte < 0x80) return BigInt.asUintN(64, value);
  }
  return reader.fail("a number is too long");
}

function readProtobufMessage(reader: Reader, depth: number, group?: number): Map<string, unknown> {
  if (depth > MAX_DEPTH) reader.fail("nested too deeply");
  const fields = new Map<string, unknown[]>();

  for (;;) {
    if (reader.done) {
      if (group !== undefined) reader.fail("a group is not closed");
      break;
    }
    const tag = readVarint(reader);
    const field = Number(tag >> 3n);
    if (field === 0 || field > 536_870_911) reader.fail("bad field number");

    let value: unknown;
    switch (Number(tag & 7n)) {
      case 0: value = simplify(readVarint(reader)); break;
      case 1: value = readFixed(reader.take(8)); break;
      case 2: value = guessLengthDelimited(reader.take(Number(readVarint(reader))), depth); break;
      case 3: value = readProtobufMessage(reader, depth + 1, field); break;
      case 4:
        if (field !== group) reader.fail("unexpected end of group");
        return unwrap(fields);
      case 5: value = readFixed(reader.take(4)); break;
      default: reader.fail("unknown wire type");
    }
    const key = String(field);
    const values = fields.get(key);
    if (values) values.push(value);
    else fields.set(key, [value]);
  }
  return unwrap(fields);
}

function unwrap(fields: Map<string, unknown[]>): Map<string, unknown> {
  return new Map([...fields].map(([key, values]) => [key, values.length === 1 ? values[0] : values]));
}

/** Fixed-width fields may be integers or floats, so show both readings. */
function readFixed(data: Bytes): Map<string, unknown> {
  const view = new DataView(data.buffer);
  return data.length === 4
    ? new Map<string, unknown>([["int", view.getUint32(0, true)], ["float", view.getFloat32(0, true)]])
    : new Map<string, unknown>([["int", simplify(view.getBigUint64(0, true))], ["float", view.getFloat64(0, true)]]);
}

/** Control characters that do not appear in ordinary text */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

function guessLengthDelimited(data: Bytes, depth: number): unknown {
  if (data.length === 0) return "";
  const text = decodeUtf8(data);
  const isText = text !== null && !CONTROL_CHARACTERS.test(text);
  // Tabs and line breaks are also common field tags and lengths, so text with
  // them only counts as text when it does not parse as a message
  if (isText && !/[\t\n\r]/.test(text)) return text;
  try {
    return readProtobufMessage(new Reader(data, "Protobuf"), depth + 1);
  } catch {
    return isText ? text : data;
  }
}
