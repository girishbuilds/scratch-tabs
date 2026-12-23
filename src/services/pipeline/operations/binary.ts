import { OperationDefinition } from "../types";
import { operationRegistry } from "../OperationRegistry";
import {
  BINARY_INPUT_OPTIONS,
  type Bytes,
  bytesToOutput,
  hexToBytes,
  inputToBytes,
  readBinaryInput,
} from "../bytes";
import { decodeCbor, decodeMessagePack, decodeProtobuf, toJsonText } from "../binaryDecoders";

/**
 * Binary Pipeline Operations
 *
 * UTF-16, hex dumps, bit and byte manipulation, and binary message formats.
 */

const ENDIAN_OPTIONS = [
  { value: "le", label: "Little Endian (Windows, PowerShell)" },
  { value: "be", label: "Big Endian" },
];

function swapPairs(bytes: Bytes): Bytes {
  return bytes.map((_, i) => bytes[i ^ 1]);
}

/** Byte order from the BOM, or from which half of each pair is mostly zero. */
function detectUtf16Endian(bytes: Bytes): "le" | "be" {
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return "be";
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return "le";
  let evenZeros = 0;
  let oddZeros = 0;
  bytes.forEach((byte, i) => {
    if (byte !== 0) return;
    if (i % 2 === 0) evenZeros++;
    else oddZeros++;
  });
  return evenZeros > oddZeros ? "be" : "le";
}

const BYTES_PER_ROW = 16;

function toAscii(bytes: Bytes): string {
  return Array.from(bytes, (b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : ".")).join("");
}

function toHexDump(bytes: Bytes): string {
  const rows: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += BYTES_PER_ROW) {
    const row = bytes.subarray(offset, offset + BYTES_PER_ROW);
    const cells = Array.from(row, (byte) => byte.toString(16).padStart(2, "0"));
    const hex = `${cells.slice(0, 8).join(" ").padEnd(23)}  ${cells.slice(8).join(" ").padEnd(23)}`;
    rows.push(`${offset.toString(16).padStart(8, "0")}  ${hex}  |${toAscii(row)}|`);
  }
  return rows.join("\n");
}

interface DumpRow {
  line: number;
  offset: string;
  cells: string[];
  /** Cells are 16-bit words with the low byte last, as in plain hexdump */
  isWords: boolean;
}

function readDumpRow(text: string, line: number): DumpRow {
  const match = text.match(/^\s*([0-9a-f]{4,16})(:?)(?:\s+(.*))?$/i);
  if (!match) throw new Error(`Line ${line} is not a hex dump row`);
  const [, offset, colon, rest = ""] = match;
  const unsupported = (format: string) =>
    new Error(`Line ${line} looks like the output of ${format}. Use hexdump -C or plain xxd instead.`);

  // xxd puts two spaces before the text column; hexdump and od use | or >
  const [hex, ...after] = colon ? rest.split(/\s{2,}/) : rest.split(/[|>]/);
  const cells = hex.trim().split(/\s+/).filter(Boolean);
  if (colon) {
    // One character of text per cell, where hex cells this long would have four
    const isOneByteEach = after.length > 0 && after.join("  ").trimEnd().length <= cells.length;
    if (isOneByteEach && cells.every((cell) => /^[01]{8}$/.test(cell))) {
      throw unsupported("xxd -b");
    }
    const characters = cells.map((cell) => hexToBytesOrNull(cell));
    const reversed = characters.map((bytes) => bytes && toAscii(bytes.slice().reverse())).join("");
    const isGroupOf4 = cells.every((cell) => cell.length === 8);
    const forward = characters.map((bytes) => bytes && toAscii(bytes)).join("");
    // xxd -e pads a short last group, which leaves it among the text
    const shown = text.slice(-reversed.length);
    if (isGroupOf4 && reversed !== forward && (shown === reversed || (after.length > 1 && /^[0-9a-f]{2,6}$/i.test(after[0])))) {
      throw unsupported("xxd -e");
    }
  } else if (cells.some((cell) => cell.length !== cells[0].length || ![2, 4].includes(cell.length))) {
    if (cells.every((cell) => /^[0-7]{6}$/.test(cell))) throw unsupported("od without -x");
    const invalid = cells.find((cell) => !/^[0-9a-f]{2}$/i.test(cell));
    throw new Error(`Line ${line} has invalid hex "${invalid}"`);
  }
  for (const cell of cells) {
    if (!/^(?:[0-9a-f]{2})+$/i.test(cell)) throw new Error(`Line ${line} has invalid hex "${cell}"`);
  }
  return { line, offset, cells, isWords: !colon && cells[0]?.length === 4 };
}

function hexToBytesOrNull(cell: string): Bytes | null {
  return /^(?:[0-9a-f]{2})+$/i.test(cell) ? hexToBytes(cell) : null;
}

/** Reads the layouts of `hexdump -C`, `hexdump`, `xxd`, `od -x` and `od -t x1`. */
function fromHexDump(dump: string): Bytes {
  const rows: (DumpRow | "*")[] = [];
  dump.split(/\r\n|\r|\n/).forEach((text, index) => {
    if (text.trim() === "*") rows.push("*");
    else if (text.trim()) rows.push(readDumpRow(text, index + 1));
  });
  const [first, second] = rows;
  if (!first) return new Uint8Array();
  if (first === "*") throw new Error("Line 1 has an unexpected offset");
  const sizeOf = (row: DumpRow) => row.cells.join("").length / 2;
  if (rows.length === 1 && first.cells.length === 0 && /[1-9a-f]/i.test(first.offset)) {
    throw new Error("There are no bytes after the offset. For hex without offsets, use From Hex.");
  }

  // od counts in octal unless told otherwise, hexdump and xxd in hex
  const isOctal =
    second !== undefined &&
    second !== "*" &&
    sizeOf(first) > 7 &&
    parseInt(second.offset, 8) - parseInt(first.offset, 8) === sizeOf(first) &&
    parseInt(second.offset, 16) - parseInt(first.offset, 16) !== sizeOf(first);
  const position = (row: DumpRow) => parseInt(row.offset, isOctal ? 8 : 16);

  const base = position(first);
  const output: number[] = [];
  let repeat = false;
  for (const row of rows) {
    if (row === "*") {
      repeat = true;
      continue;
    }
    const start = position(row) - base;
    const problem = new Error(`Line ${row.line} has an unexpected offset. Rows may be missing.`);
    if (repeat) {
      // "*" means the previous row repeats up to this offset
      const previous = output.slice(-BYTES_PER_ROW);
      if (previous.length === 0 || start - output.length > 50_000_000) throw problem;
      while (output.length < start) output.push(previous[output.length % previous.length]);
      repeat = false;
    }
    // Words are padded to an even length, and the last offset gives the real one
    if (row.cells.length === 0 && start === output.length - 1) output.pop();
    if (start !== output.length) throw problem;
    for (const cell of row.cells) {
      const bytes = hexToBytes(cell);
      output.push(...(row.isWords ? bytes.reverse() : bytes));
    }
  }
  return Uint8Array.from(output);
}

const binaryInput = {
  name: "inputFormat",
  label: "Input Format",
  type: "select" as const,
  default: "auto",
  options: BINARY_INPUT_OPTIONS,
  description: "Auto uses the bytes of the previous step, then tries hex and Base64",
};

const indentParam = { name: "indent", label: "Indent Size", type: "number" as const, default: 2, min: 0, max: 8 };

export const binaryOperations: OperationDefinition[] = [
  // === UTF-16 ===
  {
    id: "encoding.utf16-decode",
    name: "Decode UTF-16",
    description: "Read bytes as UTF-16 text, such as a PowerShell -EncodedCommand after Base64 Decode",
    categories: ["encoding"],
    parameters: [
      {
        name: "endian",
        label: "Byte Order",
        type: "select",
        default: "auto",
        options: [{ value: "auto", label: "Auto" }, ...ENDIAN_OPTIONS],
      },
    ],
    execute: (input, params, context) => {
      const bytes = inputToBytes(input, context);
      if (bytes.length % 2 !== 0) throw new Error("UTF-16 data must have an even number of bytes");
      const endian = params.endian === "le" || params.endian === "be" ? params.endian : detectUtf16Endian(bytes);
      return new TextDecoder("utf-16le").decode(endian === "be" ? swapPairs(bytes) : bytes);
    },
    keywords: ["utf16", "utf-16", "unicode", "powershell", "encodedcommand", "wide", "decode"],
    source: "core",
  },
  {
    id: "encoding.utf16-encode",
    name: "Encode UTF-16",
    description: "Convert text to UTF-16 bytes. Follow with Base64 Encode to build a PowerShell -EncodedCommand",
    categories: ["encoding"],
    parameters: [
      { name: "endian", label: "Byte Order", type: "select", default: "le", options: ENDIAN_OPTIONS },
      { name: "bom", label: "Add Byte Order Mark", type: "boolean", default: false },
    ],
    execute: (input, params, context) => {
      const text = params.bom ? `\uFEFF${input}` : input;
      const bytes = new Uint8Array(text.length * 2);
      const view = new DataView(bytes.buffer);
      for (let i = 0; i < text.length; i++) view.setUint16(i * 2, text.charCodeAt(i), params.endian !== "be");
      return bytesToOutput(bytes, context);
    },
    keywords: ["utf16", "utf-16", "unicode", "powershell", "encodedcommand", "wide", "encode"],
    source: "core",
  },

  // === HEX DUMP ===
  {
    id: "encoding.to-hexdump",
    name: "To Hex Dump",
    description: "Show bytes as offsets, hex and ASCII, like `hexdump -C`",
    categories: ["encoding"],
    parameters: [],
    execute: (input, _params, context) => toHexDump(inputToBytes(input, context)),
    keywords: ["hexdump", "hex dump", "xxd", "binary", "offset", "ascii"],
    source: "core",
  },
  {
    id: "encoding.from-hexdump",
    name: "From Hex Dump",
    description: "Read the output of `hexdump`, `xxd` or `od -x` back into its original bytes",
    categories: ["encoding"],
    parameters: [],
    execute: (input, _params, context) => bytesToOutput(fromHexDump(input), context),
    keywords: ["hexdump", "hex dump", "xxd", "binary", "reverse"],
    source: "core",
  },

  // === BITS & BYTES ===
  {
    id: "logic.bit-shift",
    name: "Rotate / Shift Bits",
    description: "Rotate (ROL, ROR) or shift (SHL, SHR) the bits of every byte",
    categories: ["logic"],
    parameters: [
      {
        name: "operation",
        label: "Operation",
        type: "select",
        default: "rol",
        options: [
          { value: "rol", label: "Rotate Left" },
          { value: "ror", label: "Rotate Right" },
          { value: "shl", label: "Shift Left" },
          { value: "shr", label: "Shift Right" },
        ],
      },
      { name: "amount", label: "Bits", type: "number", default: 1, min: 0, max: 7 },
    ],
    execute: (input, params, context) => {
      const amount = Number(params.amount ?? 1);
      if (!Number.isInteger(amount) || amount < 0 || amount > 7) throw new Error("Bits must be from 0 to 7");
      // Uint8Array keeps the low 8 bits of each result
      const shift: Record<string, (byte: number) => number> = {
        rol: (byte) => (byte << amount) | (byte >> (8 - amount)),
        ror: (byte) => (byte >> amount) | (byte << (8 - amount)),
        shl: (byte) => byte << amount,
        shr: (byte) => byte >> amount,
      };
      const apply = shift[String(params.operation ?? "rol")];
      if (!apply) throw new Error(`Unknown operation: ${params.operation}`);
      return bytesToOutput(inputToBytes(input, context).map(apply), context);
    },
    keywords: ["rotate", "shift", "rol", "ror", "shl", "shr", "bitwise", "bits", "malware"],
    source: "core",
  },
  {
    id: "logic.swap-bytes",
    name: "Swap Byte Order",
    description: "Reverse the bytes in every 2, 4 or 8 byte word, or in the whole input (endianness)",
    categories: ["logic"],
    parameters: [
      {
        name: "wordSize",
        label: "Word Size",
        type: "select",
        default: "4",
        options: [
          { value: "2", label: "2 bytes (16-bit)" },
          { value: "4", label: "4 bytes (32-bit)" },
          { value: "8", label: "8 bytes (64-bit)" },
          { value: "all", label: "Whole input" },
        ],
      },
    ],
    execute: (input, params, context) => {
      const bytes = inputToBytes(input, context);
      const size = params.wordSize === "all" ? bytes.length : Number(params.wordSize ?? 4);
      if (size > 0 && bytes.length % size !== 0) {
        throw new Error(`Input is ${bytes.length} bytes, which is not a multiple of ${size}`);
      }
      return bytesToOutput(
        bytes.map((_, i) => bytes[i - (i % size) + size - 1 - (i % size)]),
        context,
      );
    },
    keywords: ["endian", "swap", "byte order", "little", "big", "reverse"],
    source: "core",
  },

  // === CLASSICAL CIPHERS ===
  {
    id: "encryption.caesar",
    name: "Caesar Cipher",
    description: "Shift letters by a number of places, or list all 25 shifts to crack a message",
    categories: ["encryption"],
    parameters: [
      {
        name: "mode",
        label: "Mode",
        type: "select",
        default: "encrypt",
        options: [
          { value: "encrypt", label: "Encrypt" },
          { value: "decrypt", label: "Decrypt" },
          { value: "all", label: "Try All Shifts" },
        ],
      },
      { name: "shift", label: "Shift", type: "number", default: 3, min: 0, max: 25 },
    ],
    execute: (input, params) => {
      const shift = Math.trunc(Number(params.shift ?? 3)) || 0;
      if (params.mode === "all") {
        return Array.from({ length: 25 }, (_, i) => `${String(i + 1).padStart(2)}: ${shiftLetters(input, () => -(i + 1))}`).join("\n");
      }
      return shiftLetters(input, () => (params.mode === "decrypt" ? -shift : shift));
    },
    keywords: ["caesar", "cipher", "shift", "rot", "brute force", "crack", "ctf"],
    source: "core",
  },
  {
    id: "encryption.vigenere",
    name: "Vigenère Cipher",
    description: "Encrypt or decrypt letters with a repeating keyword",
    categories: ["encryption"],
    parameters: [
      {
        name: "mode",
        label: "Mode",
        type: "select",
        default: "encrypt",
        options: [
          { value: "encrypt", label: "Encrypt" },
          { value: "decrypt", label: "Decrypt" },
        ],
      },
      { name: "key", label: "Keyword", type: "string", default: "", required: true, placeholder: "LEMON" },
    ],
    execute: (input, params) => {
      const key = String(params.key ?? "").toUpperCase().replace(/[^A-Z]/g, "");
      if (!key) throw new Error("The keyword must contain letters");
      const sign = params.mode === "decrypt" ? -1 : 1;
      return shiftLetters(input, (index) => sign * (key.charCodeAt(index % key.length) - 65));
    },
    keywords: ["vigenere", "cipher", "keyword", "polyalphabetic", "ctf"],
    source: "core",
  },

  // === BINARY MESSAGE FORMATS ===
  {
    id: "msgpack.to-json",
    name: "MessagePack to JSON",
    description: "Decode MessagePack data to JSON. Binary values are shown as 0x hex.",
    categories: ["conversion", "json"],
    parameters: [binaryInput, indentParam],
    execute: (input, params, context) =>
      input ? toJsonText(decodeMessagePack(readBinaryInput(input, params.inputFormat, context)), Number(params.indent ?? 2)) : "",
    keywords: ["messagepack", "msgpack", "decode", "binary", "json"],
    source: "core",
  },
  {
    id: "cbor.to-json",
    name: "CBOR to JSON",
    description: "Decode CBOR data (WebAuthn, COSE, IoT) to JSON. Binary values are shown as 0x hex.",
    categories: ["conversion", "json"],
    parameters: [binaryInput, indentParam],
    execute: (input, params, context) =>
      input ? toJsonText(decodeCbor(readBinaryInput(input, params.inputFormat, context)), Number(params.indent ?? 2)) : "",
    keywords: ["cbor", "cose", "webauthn", "decode", "binary", "json"],
    source: "core",
  },
  {
    id: "protobuf.to-json",
    name: "Protobuf to JSON",
    description: "Decode a Protobuf message without its .proto file, like `protoc --decode_raw`. Keys are field numbers.",
    categories: ["conversion", "json"],
    parameters: [binaryInput, indentParam],
    execute: (input, params, context) =>
      input ? toJsonText(decodeProtobuf(readBinaryInput(input, params.inputFormat, context)), Number(params.indent ?? 2)) : "",
    keywords: ["protobuf", "protocol buffers", "grpc", "decode", "raw", "binary", "json"],
    source: "core",
  },
];

/** Shift A-Z and a-z. `shiftFor` receives the count of letters seen so far. */
function shiftLetters(text: string, shiftFor: (letterIndex: number) => number): string {
  let index = 0;
  return text.replace(/[a-z]/gi, (letter) => {
    const base = letter <= "Z" ? 65 : 97;
    const shifted = (letter.charCodeAt(0) - base + shiftFor(index++)) % 26;
    return String.fromCharCode(base + ((shifted + 26) % 26));
  });
}

// Self-register all operations
binaryOperations.forEach((op) => operationRegistry.register(op));
