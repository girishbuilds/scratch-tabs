/**
 * JWT Pipeline Operations
 *
 * Decoding and signing are core operations; verification lives here because it
 * shares the tablet's key handling.
 */

import { operationRegistry } from "../../services/pipeline/OperationRegistry";
import type { OperationDefinition } from "../../services/pipeline/types";
import { verifyJwt } from "./utils/jwtUtils";
import type { KeyType } from "./types";

export const jwtOperations: OperationDefinition[] = [
  {
    id: "jwt.verify",
    name: "Verify JWT",
    description: "Check a JWT signature against a secret (HS256/384/512) or a PEM public key (RS, PS and ES algorithms)",
    categories: ["encoding", "encryption"],
    parameters: [
      {
        name: "key",
        label: "Secret or Public Key",
        type: "textarea",
        default: "",
        required: true,
        placeholder: "your-256-bit-secret or -----BEGIN PUBLIC KEY-----",
      },
      {
        name: "keyType",
        label: "Key Format",
        type: "select",
        default: "text",
        options: [
          { value: "text", label: "Text or PEM" },
          { value: "base64", label: "Base64" },
        ],
      },
      {
        name: "output",
        label: "Output",
        type: "select",
        default: "summary",
        options: [
          { value: "summary", label: "Summary" },
          { value: "json", label: "JSON" },
          { value: "token", label: "The Token (fail if invalid)" },
        ],
        description: "Choose the token to stop the pipeline when the signature is wrong",
      },
    ],
    execute: async (input, params, context) => {
      const token = input.trim().replace(/^Bearer\s+/i, "");
      if (!token) return "";
      const key = String(params.key ?? "");
      if (!key.trim()) throw new Error("A secret or public key is required");

      const { isValid, error, warning } = await verifyJwt(
        token,
        key.trim().startsWith("-----BEGIN") ? key.trim() : key,
        (params.keyType as KeyType) ?? "text",
      );
      if (warning) context?.warn?.(warning);

      if (params.output === "json") {
        return JSON.stringify({ valid: isValid, ...(error && { error }), ...(warning && { warning }) }, null, 2);
      }
      if (params.output === "token") {
        if (!isValid) throw new Error(`Invalid JWT: ${error}`);
        return token;
      }
      return isValid ? "Valid signature" : `Invalid: ${error}`;
    },
    keywords: ["jwt", "verify", "signature", "token", "validate", "auth", "hs256", "rs256", "es256"],
    source: "tablet",
  },
];

jwtOperations.forEach((op) => operationRegistry.register(op));
