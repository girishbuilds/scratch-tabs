/**
 * cURL Pipeline Operations
 */

import { operationRegistry } from "../../services/pipeline/OperationRegistry";
import type { OperationDefinition } from "../../services/pipeline/types";
import { stringifyExact } from "../../services/pipeline/exactJson";
import { parseCurlRequest } from "./utils/curlToRequest";

export const curlOperations: OperationDefinition[] = [
  {
    id: "curl.to-json",
    name: "cURL to JSON",
    description: "Read a cURL command into JSON: method, URL, query, headers, auth and body",
    categories: ["parsing", "web", "json"],
    parameters: [
      { name: "indent", label: "Indent Size", type: "number", default: 2, min: 0, max: 8 },
    ],
    execute: (input, params) =>
      input.trim() ? stringifyExact(parseCurlRequest(input), Number(params.indent ?? 2)) : "",
    keywords: ["curl", "parse", "http", "request", "json", "headers", "api"],
    source: "format",
  },
];

curlOperations.forEach((op) => operationRegistry.register(op));
