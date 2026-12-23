import { OperationDefinition, ParameterDefinition } from "../types";
import { operationRegistry } from "../OperationRegistry";
import {
  BINARY_INPUT_OPTIONS,
  type Bytes,
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  bytesToLatin1,
  bytesToOutput,
  hexToBytes,
  inputToBytes,
  readBinaryInput,
  utf8ToBytes,
} from "../bytes";

import { aesFallback } from "../aesFallback";

/**
 * AES with a raw key and IV, for data encrypted by other tools.
 * AES Encrypt / Decrypt in crypto.ts derive the key from a passphrase instead.
 */

const sharedParameters: ParameterDefinition[] = [
  {
    name: "mode",
    label: "Mode",
    type: "select",
    default: "CBC",
    options: [
      { value: "CBC", label: "CBC (PKCS#7 padding)" },
      { value: "CTR", label: "CTR" },
      { value: "GCM", label: "GCM (tag at the end)" },
    ],
  },
  {
    name: "key",
    label: "Key",
    type: "string",
    default: "",
    required: true,
    description: "16, 24 or 32 bytes for AES-128, AES-192 or AES-256",
  },
  {
    name: "iv",
    label: "IV / Counter",
    type: "string",
    default: "",
    required: true,
    description: "16 bytes for CBC and CTR, usually 12 for GCM",
  },
  {
    name: "keyFormat",
    label: "Key and IV Format",
    type: "select",
    default: "hex",
    options: [
      { value: "hex", label: "Hexadecimal" },
      { value: "base64", label: "Base64" },
      { value: "text", label: "Text (UTF-8)" },
    ],
  },
];

function readSecret(value: unknown, format: unknown, label: string): Bytes {
  const text = String(value ?? "");
  if (!text) throw new Error(`${label} is required`);
  try {
    if (format === "text") return utf8ToBytes(text);
    return format === "base64" ? base64ToBytes(text) : hexToBytes(text);
  } catch (error) {
    throw new Error(`${label}: ${(error as Error).message}`);
  }
}

/** Check the settings and return the function that does the work. */
async function prepare(
  params: Record<string, unknown>,
  usage: "encrypt" | "decrypt",
): Promise<(data: Bytes) => Promise<Bytes>> {
  const mode = String(params.mode ?? "CBC");
  const key = readSecret(params.key, params.keyFormat, "Key");
  const iv = readSecret(params.iv, params.keyFormat, "IV");
  if (![16, 24, 32].includes(key.length)) {
    throw new Error(`The key must be 16, 24 or 32 bytes, but is ${key.length}`);
  }
  if (mode !== "GCM" && iv.length !== 16) {
    throw new Error(`The IV must be 16 bytes for ${mode}, but is ${iv.length}`);
  }

  const name = `AES-${mode}`;
  const algorithm: AesCbcParams | AesCtrParams | AesGcmParams =
    // The whole block counts up, as in OpenSSL
    mode === "CTR" ? { name, counter: iv, length: 128 } : { name, iv };
  try {
    const cryptoKey = await crypto.subtle.importKey("raw", key, name, false, [usage]);
    return (data: Bytes) => crypto.subtle[usage](algorithm, cryptoKey, data).then((output) => new Uint8Array(output));
  } catch (error) {
    // Chrome has no 192-bit AES
    if (key.length !== 24) throw error;
    return async (data: Bytes) => aesFallback(mode, usage, key, iv, data);
  }
}

export const aesRawOperations: OperationDefinition[] = [
  {
    id: "crypto.aes-raw-encrypt",
    name: "AES Encrypt (Raw Key)",
    description: "Encrypt with AES-CBC, CTR or GCM using your own key and IV, compatible with OpenSSL",
    categories: ["encryption"],
    parameters: [
      ...sharedParameters,
      {
        name: "outputFormat",
        label: "Output Format",
        type: "select",
        default: "base64",
        options: [
          { value: "base64", label: "Base64" },
          { value: "hex", label: "Hexadecimal" },
          { value: "raw", label: "Raw Bytes" },
        ],
      },
    ],
    execute: async (input, params, context) => {
      const encrypt = await prepare(params, "encrypt");
      const output = await encrypt(inputToBytes(input, context));
      if (params.outputFormat === "hex") return bytesToHex(output);
      if (params.outputFormat === "raw") {
        context?.setOutputBytes?.(output);
        return bytesToLatin1(output);
      }
      return bytesToBase64(output);
    },
    keywords: ["aes", "encrypt", "cbc", "ctr", "gcm", "openssl", "key", "iv", "cipher"],
    source: "core",
  },
  {
    id: "crypto.aes-raw-decrypt",
    name: "AES Decrypt (Raw Key)",
    description: "Decrypt AES-CBC, CTR or GCM data from OpenSSL or any other tool using its key and IV",
    categories: ["encryption"],
    parameters: [
      ...sharedParameters,
      {
        name: "inputFormat",
        label: "Input Format",
        type: "select",
        default: "auto",
        options: BINARY_INPUT_OPTIONS,
        description: "Auto uses the bytes of the previous step, then tries hex and Base64",
      },
    ],
    execute: async (input, params, context) => {
      if (!input) return "";
      const decrypt = await prepare(params, "decrypt");
      const data = readBinaryInput(input, params.inputFormat, context);
      let output: Bytes;
      try {
        output = await decrypt(data);
      } catch {
        throw new Error("Decryption failed: wrong key, IV or mode, or corrupted data");
      }
      return bytesToOutput(output, context);
    },
    keywords: ["aes", "decrypt", "cbc", "ctr", "gcm", "openssl", "key", "iv", "cipher"],
    source: "core",
  },
];

// Self-register all operations
aesRawOperations.forEach((op) => operationRegistry.register(op));
