/**
 * Secret Scanner Pipeline Operations
 */

import { operationRegistry } from "../../services/pipeline/OperationRegistry";
import type { OperationDefinition } from "../../services/pipeline/types";
import { scanSecrets } from "./engine/scanEngine";
import { createSafeReport } from "./engine/redaction";

export const secretScannerOperations: OperationDefinition[] = [
  {
    id: "secrets.redact",
    name: "Redact Secrets",
    description: "Find API keys, tokens, passwords and private keys, and replace them with placeholders",
    categories: ["redaction"],
    parameters: [
      {
        name: "output",
        label: "Output",
        type: "select",
        default: "redacted",
        options: [
          { value: "redacted", label: "Redacted Text" },
          { value: "report", label: "Report of Findings" },
        ],
        description: "The report never contains the secrets themselves",
      },
    ],
    execute: (input, params) => {
      if (!input.trim()) return input;
      const { findings, redactedContent } = scanSecrets(input);
      return params.output === "report" ? createSafeReport(findings) : redactedContent;
    },
    keywords: ["secret", "redact", "api key", "token", "password", "credential", "leak", "scan", "mask"],
    source: "tablet",
  },
];

secretScannerOperations.forEach((op) => operationRegistry.register(op));
