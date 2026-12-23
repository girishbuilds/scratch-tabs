/**
 * .env Pipeline Operations
 */

import { operationRegistry } from "../../services/pipeline/OperationRegistry";
import type { OperationDefinition } from "../../services/pipeline/types";
import { readEnvValues } from "./utils/envValues";

export const dotenvOperations: OperationDefinition[] = [
  {
    id: "dotenv.to-json",
    name: ".env to JSON",
    description: "Convert .env variables to a JSON object. Values stay strings; comments are dropped.",
    categories: ["conversion", "json"],
    parameters: [],
    execute: (input, _params, context) => {
      const { values, skipped } = readEnvValues(input);
      if (skipped > 0) {
        context?.warn?.(`Skipped ${skipped} ${skipped === 1 ? "line that is" : "lines that are"} not NAME=value`);
      }
      return JSON.stringify(values, null, 2);
    },
    keywords: ["env", "dotenv", "environment", "variables", "json", "config", "convert"],
    source: "format",
  },
];

dotenvOperations.forEach((op) => operationRegistry.register(op));
