/**
 * PEM / X.509 Pipeline Operations
 */

import { operationRegistry } from "../../services/pipeline/OperationRegistry";
import type { OperationDefinition } from "../../services/pipeline/types";
import { bytesToHex } from "../../services/pipeline/bytes";
import {
  computeFingerprint,
  parsePemBlocks,
  parseX509Certificate,
  type PemBlock,
  type X509Certificate,
} from "./utils/x509Parser";

const DAMAGED = "The certificate is damaged or incomplete";

async function describeCertificate(der: Uint8Array): Promise<Record<string, unknown>> {
  let certificate: X509Certificate;
  try {
    certificate = parseX509Certificate(der);
  } catch {
    throw new Error(DAMAGED);
  }
  const { notBefore, notAfter, ...cert } = certificate;
  return {
    type: "CERTIFICATE",
    ...cert,
    notBefore: notBefore.toISOString(),
    notAfter: notAfter.toISOString(),
    expired: notAfter.getTime() < Date.now(),
    sha256Fingerprint: await computeFingerprint(der),
  };
}

/** Describe a block. Key material is never included. */
async function describeBlock(block: PemBlock, index: number, all: PemBlock[]): Promise<Record<string, unknown>> {
  switch (block.type) {
    case "CERTIFICATE":
      return describeCertificate(block.der);
    case "CSR":
      return { type: "CSR", subject: block.subject };
    case "OTHER":
      // The parser files certificates it cannot read under their label
      if (block.label === "CERTIFICATE") throw new Error(all.length > 1 ? `Block ${index + 1}: ${DAMAGED}` : DAMAGED);
      return { type: "OTHER", label: block.label };
    default:
      return { type: block.type, keyType: block.keyType };
  }
}

export const pemOperations: OperationDefinition[] = [
  {
    id: "pem.decode",
    name: "Decode Certificate",
    description: "Read X.509 certificates (PEM or DER) into JSON: subject, issuer, validity, SANs, key usage and fingerprint",
    categories: ["encryption", "parsing"],
    parameters: [
      { name: "indent", label: "Indent Size", type: "number", default: 2, min: 0, max: 8 },
    ],
    execute: async (input, params, context) => {
      if (!input.trim()) return "";
      const indent = Number(params.indent ?? 2);
      const blocks = parsePemBlocks(input);

      if (blocks.length === 0) {
        const der = context?.inputBytes;
        // DER always starts with a SEQUENCE tag
        if (der && bytesToHex(der.subarray(0, 1)) === "30") {
          return JSON.stringify(await describeCertificate(der), null, indent);
        }
        throw new Error("No PEM blocks found (expected -----BEGIN CERTIFICATE-----)");
      }

      const described = await Promise.all(blocks.map(describeBlock));
      return JSON.stringify(described.length === 1 ? described[0] : described, null, indent);
    },
    keywords: ["certificate", "x509", "pem", "der", "ssl", "tls", "decode", "san", "fingerprint", "expiry"],
    source: "format",
  },
];

pemOperations.forEach((op) => operationRegistry.register(op));
