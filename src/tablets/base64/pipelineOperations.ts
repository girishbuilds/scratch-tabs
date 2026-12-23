/**
 * Base64 Pipeline Operations
 *
 * Registers Base64-specific operations to the pipeline registry.
 * This file self-registers operations when imported.
 *
 * These operations share the tablet's Base64 formats, but work on bytes so that
 * binary data passes through a pipeline unchanged.
 */

import { operationRegistry } from "../../services/pipeline/OperationRegistry";
import { ExecutionContext, OperationDefinition } from "../../services/pipeline/types";
import {
  type Bytes,
  bytesToBase64,
  bytesToLatin1,
  bytesToOutput,
  inputToBytes,
  latin1ToBytes,
} from "../../services/pipeline/bytes";
import { base64Formats, getFormatById } from "./utils/base64Formats";

/**
 * Build format options from the available Base64 formats
 */
const formatOptions = base64Formats.map((f) => ({
  value: f.id,
  label: f.name,
}));

/**
 * Encoding options
 */
const encodingOptions = [
  { value: "utf8", label: "UTF-8" },
  { value: "ascii", label: "ASCII" },
  { value: "latin1", label: "Latin-1 (ISO-8859-1)" },
];

/** Highest character code of the single-byte encodings */
const SINGLE_BYTE: Record<string, { label: string; max: number }> = {
  ascii: { label: "ASCII", max: 0x7f },
  latin1: { label: "Latin-1", max: 0xff },
};

function encodePipelineBase64(
  input: string,
  formatId: string,
  encoding: string,
  context: ExecutionContext,
): string {
  let bytes = inputToBytes(input, context);
  const singleByte = SINGLE_BYTE[encoding];
  // Bytes from an earlier step are already encoded
  if (singleByte && !context?.inputBytes) {
    const encoded = latin1ToBytes(input);
    if (!encoded || encoded.some((byte) => byte > singleByte.max)) {
      throw new Error(
        `Encoding failed: the input has characters that ${singleByte.label} cannot represent`,
      );
    }
    bytes = encoded;
  }
  return getFormatById(formatId).fromStandard(bytesToBase64(bytes));
}

function decodePipelineBase64(
  input: string,
  formatId: string,
  encoding: string,
  context: ExecutionContext,
): string {
  let bytes: Bytes;
  try {
    bytes = latin1ToBytes(atob(getFormatById(formatId).toStandard(input)))!;
  } catch {
    throw new Error("Decoding failed: Invalid Base64 input");
  }
  if (encoding === "utf8") return bytesToOutput(bytes, context);
  context?.setOutputBytes?.(bytes);
  return bytesToLatin1(bytes);
}

/**
 * Base64 operations for the pipeline
 */
const base64Operations: OperationDefinition[] = [
  {
    id: "base64.encode",
    name: "Base64 Encode",
    description: "Encode text to Base64 format",
    categories: ["encoding"],
    parameters: [
      {
        name: "format",
        label: "Format",
        type: "select",
        default: "standard",
        options: formatOptions,
        description: "The Base64 variant to use",
      },
      {
        name: "encoding",
        label: "Text Encoding",
        type: "select",
        default: "utf8",
        options: encodingOptions,
        description: "Character encoding of the input text",
      },
    ],
    processingMode: "configurable",
    execute: (input, params, context) => {
      const format = (params.format as string) ?? "standard";
      const encoding = (params.encoding as string) ?? "utf8";
      return encodePipelineBase64(input, format, encoding, context);
    },
    keywords: ["encode", "convert", "base64", "binary"],
    icon: "FileCode",
    source: "tablet",
  },
  {
    id: "base64.decode",
    name: "Base64 Decode",
    description: "Decode Base64 back to text",
    categories: ["encoding"],
    parameters: [
      {
        name: "format",
        label: "Format",
        type: "select",
        default: "standard",
        options: formatOptions,
        description: "The Base64 variant to decode",
      },
      {
        name: "encoding",
        label: "Text Encoding",
        type: "select",
        default: "utf8",
        options: encodingOptions,
        description: "Character encoding for the output text",
      },
    ],
    processingMode: "configurable",
    execute: (input, params, context) => {
      const format = (params.format as string) ?? "standard";
      const encoding = (params.encoding as string) ?? "utf8";
      return decodePipelineBase64(input, format, encoding, context);
    },
    keywords: ["decode", "convert", "base64", "binary"],
    icon: "FileText",
    source: "tablet",
  },
  {
    id: "encoding.base64url-encode",
    name: "Base64URL Encode",
    description: "Encode text using URL-safe Base64 without padding, as used by JWT, OAuth PKCE, and signed URLs",
    categories: ["encoding"],
    parameters: [
      {
        name: "encoding",
        label: "Text Encoding",
        type: "select",
        default: "utf8",
        options: encodingOptions,
        description: "Character encoding of the input text",
      },
    ],
    processingMode: "configurable",
    execute: (input, params, context) => {
      const encoding = (params.encoding as string) ?? "utf8";
      return encodePipelineBase64(input, "url-safe", encoding, context);
    },
    keywords: ["base64url", "base64", "url safe", "jwt", "oauth", "pkce", "webauthn"],
    icon: "Link",
    source: "tablet",
  },
  {
    id: "encoding.base64url-decode",
    name: "Base64URL Decode",
    description: "Decode URL-safe Base64 with or without padding back to text",
    categories: ["encoding"],
    parameters: [
      {
        name: "encoding",
        label: "Text Encoding",
        type: "select",
        default: "utf8",
        options: encodingOptions,
        description: "Character encoding for the output text",
      },
    ],
    processingMode: "configurable",
    execute: (input, params, context) => {
      const encoding = (params.encoding as string) ?? "utf8";
      return decodePipelineBase64(input.trim(), "url-safe", encoding, context);
    },
    keywords: ["base64url", "base64", "url safe", "jwt", "oauth", "pkce", "webauthn"],
    icon: "Unlink",
    source: "tablet",
  },
];

// Self-register all operations
base64Operations.forEach((op) => operationRegistry.register(op));

// Export for testing and direct access if needed
export { base64Operations };
