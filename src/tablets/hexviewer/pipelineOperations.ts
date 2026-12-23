/**
 * Hex Viewer Pipeline Operations
 *
 * Exposes the tablet's file type detection and string extraction as steps.
 */

import { operationRegistry } from "../../services/pipeline/OperationRegistry";
import type { OperationDefinition } from "../../services/pipeline/types";
import {
  BINARY_INPUT_OPTIONS,
  bytesToHex,
  decodeUtf8,
  readBinaryInput,
} from "../../services/pipeline/bytes";
import { detectMagicBytes } from "./utils/magicBytes";
import { extractStrings } from "./utils/stringExtraction";

const inputFormat = {
  name: "inputFormat",
  label: "Input Format",
  type: "select" as const,
  default: "auto",
  options: BINARY_INPUT_OPTIONS,
  description: "Auto uses the bytes of the previous step, then tries hex and Base64",
};

export const hexViewerOperations: OperationDefinition[] = [
  {
    id: "binary.detect-type",
    name: "Detect File Type",
    description: "Identify a file from its first bytes (PNG, PDF, ZIP, ELF, GZip and more)",
    categories: ["encoding", "utilities"],
    parameters: [
      inputFormat,
      {
        name: "outputFormat",
        label: "Output Format",
        type: "select",
        default: "text",
        options: [
          { value: "text", label: "Text" },
          { value: "json", label: "JSON" },
        ],
      },
    ],
    execute: (input, params, context) => {
      if (!input) return "";
      const bytes = readBinaryInput(input, params.inputFormat, context);
      const match = detectMagicBytes(bytes);
      const isText = !match && decodeUtf8(bytes) !== null;
      const result = {
        type: match?.type ?? (isText ? "Text (UTF-8)" : "Unknown"),
        mime: match?.mime ?? (isText ? "text/plain" : "application/octet-stream"),
        extension: match?.extension ?? (isText ? "txt" : "bin"),
        size: bytes.length,
        firstBytes: bytesToHex(bytes.subarray(0, 8)).toUpperCase(),
      };
      if (params.outputFormat === "json") return JSON.stringify(result, null, 2);
      return `${result.type}\nMIME type: ${result.mime}\nExtension: .${result.extension}\nSize: ${result.size} bytes`;
    },
    keywords: ["magic", "bytes", "file", "type", "mime", "signature", "detect", "binary"],
    source: "tablet",
  },
  {
    id: "binary.extract-strings",
    name: "Extract Strings from Binary",
    description: "List runs of printable ASCII found in binary data, like the `strings` command",
    categories: ["extraction", "encoding"],
    parameters: [
      inputFormat,
      { name: "minLength", label: "Minimum Length", type: "number", default: 4, min: 1, max: 100 },
      {
        name: "showOffsets",
        label: "Show Offsets",
        type: "boolean",
        default: false,
        description: "Put the hex position of each string in front of it",
      },
    ],
    execute: (input, params, context) => {
      if (!input) return "";
      const minLength = Math.max(1, Number(params.minLength) || 4);
      return extractStrings(readBinaryInput(input, params.inputFormat, context), minLength)
        .map(({ offset, value }) =>
          params.showOffsets ? `${offset.toString(16).padStart(8, "0")}  ${value}` : value,
        )
        .join("\n");
    },
    keywords: ["strings", "binary", "extract", "ascii", "malware", "reverse engineering"],
    source: "tablet",
  },
];

hexViewerOperations.forEach((op) => operationRegistry.register(op));
