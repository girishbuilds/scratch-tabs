/**
 * JSON Pipeline Operations
 *
 * Registers JSON-specific operations to the pipeline registry.
 * This file self-registers operations when imported.
 *
 * These operations wrap the existing jsonOperations.ts functions,
 * making them available to the pipeline system.
 */

import { operationRegistry } from "../../services/pipeline/OperationRegistry";
import { OperationDefinition } from "../../services/pipeline/types";
import {
  exactText,
  findInexactNumbers,
  parseExact,
  parseRounded,
  ROUNDED_NUMBERS_WARNING,
  stringifyExact,
  stringifyRestored,
} from "../../services/pipeline/exactJson";
import {
  formatJson,
  minifyJson,
  flattenJson,
  unflattenJson,
  removeEmptyValues,
  removeComments,
  stringifyJson,
  unstringifyJsonContent,
} from "./actions/jsonOperations";
import { JSONPath } from "jsonpath-plus";
import { search as searchJmespath } from "jmespath";
import { inferSchema, validateSchema, type Schema } from "./utils/schema";
import { deepMergeJsonValues, isSafeJsonObjectKey } from "./mergeUtils";

function parseJsonInput(input: string): unknown {
  try {
    return parseRounded(input);
  } catch (error) {
    throw new Error(`Invalid JSON: ${(error as Error).message}`);
  }
}

/** True when the input is a JSON string literal (a quoted, escaped string). */
function isJsonStringLiteral(input: string): boolean {
  try {
    return typeof JSON.parse(input.trim()) === "string";
  } catch {
    // Unbalanced quotes are repaired by unstringifyJson, so treat them as strings
    const t = input.trim();
    return t.startsWith('"') || t.endsWith('"');
  }
}

/**
 * jsonpath-plus silently accepts unterminated paths such as `$.users[`.
 * Returns a description of the first unbalanced bracket or quote, or null.
 */
function findJsonPathSyntaxError(path: string): string | null {
  const closers: Record<string, string> = { "[": "]", "(": ")" };
  const stack: string[] = [];
  let quote: string | null = null;

  for (let i = 0; i < path.length; i++) {
    const ch = path[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch in closers) {
      stack.push(closers[ch]);
    } else if (ch === "]" || ch === ")") {
      if (stack.pop() !== ch) return `unexpected "${ch}" at position ${i}`;
    }
  }

  if (quote) return `unterminated string (missing ${quote})`;
  if (stack.length > 0) return `missing closing "${stack[stack.length - 1]}"`;
  return null;
}

/**
 * Run a JSONPath on ordinary numbers, so that filters can compare them, and
 * read the matches from the exact document.
 */
function queryJsonPathExact(path: string, json: unknown, input: string): unknown[] {
  const exact = parseExact(input);
  const matches = JSONPath({ path, json: json as object, resultType: "all" }) as { pointer: string; value: unknown }[];
  return matches.map(({ pointer, value }) => {
    // Strings are never rounded, and for `~` they are key names rather than the value at the pointer
    if (typeof value === "string") return value;
    return pointer
      .split("/")
      .slice(1)
      .map((key) => key.replace(/~1/g, "/").replace(/~0/g, "~"))
      .reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], exact);
  });
}

/**
 * JSON operations for the pipeline
 */
const jsonOperations: OperationDefinition[] = [
  {
    id: "json.format",
    name: "Format JSON",
    description: "Pretty-print JSON with configurable indentation",
    categories: ["json", "formatting"],
    parameters: [
      {
        name: "indent",
        label: "Indent Size",
        type: "number",
        default: 2,
        min: 1,
        max: 8,
        description: "Number of spaces for indentation",
      },
    ],
    processingMode: "entire",
    execute: (input, params) => formatJson(input, (params.indent as number) ?? 2),
    keywords: ["pretty", "beautify", "indent", "prettify"],
    icon: "Braces",
    source: "format",
  },
  {
    id: "json.minify",
    name: "Minify JSON",
    description: "Remove all whitespace from JSON",
    categories: ["json", "formatting"],
    parameters: [],
    processingMode: "entire",
    execute: (input) => minifyJson(input),
    keywords: ["compress", "compact", "minimize"],
    icon: "Minimize2",
    source: "format",
  },
  {
    id: "json.sortKeys",
    name: "Sort JSON Keys",
    description: "Alphabetically sort object keys — deep (recursive, default) or shallow (top-level only)",
    categories: ["json", "sorting"],
    parameters: [
      {
        name: "mode",
        label: "Sort Mode",
        type: "select",
        default: "deep",
        options: [
          { value: "deep", label: "Deep (recursive)" },
          { value: "shallow", label: "Shallow (top-level only)" },
        ],
      },
      {
        name: "output",
        label: "Output",
        type: "select",
        default: "pretty",
        options: [
          { value: "pretty", label: "Pretty (indented)" },
          { value: "minified", label: "Minified" },
        ],
      },
      {
        name: "indent",
        label: "Indent Size",
        type: "number",
        default: 2,
        min: 1,
        max: 8,
        description: "Spaces per level (pretty output only)",
      },
    ],
    processingMode: "entire",
    execute: (input, params) => {
      const deep = ((params.mode as string) ?? "deep") === "deep";
      const output = (params.output as string) ?? "pretty";
      const indent = (params.indent as number) ?? 2;

      const parsed = parseExact(input);

      const sortKeys = (value: unknown, recursive: boolean): unknown => {
        if (value === null || typeof value !== "object") return value;
        if (Array.isArray(value)) {
          return recursive ? value.map((item) => sortKeys(item, recursive)) : value;
        }
        const obj = value as Record<string, unknown>;
        const sorted: Record<string, unknown> = {};
        for (const key of Object.keys(obj).sort()) {
          sorted[key] = recursive ? sortKeys(obj[key], recursive) : obj[key];
        }
        return sorted;
      };

      const result = sortKeys(parsed, deep);
      return stringifyExact(result, output === "pretty" ? indent : undefined);
    },
    keywords: ["alphabetize", "order", "organize", "sort", "keys"],
    icon: "ArrowDownAZ",
    source: "format",
  },
  {
    id: "json.flatten",
    name: "Flatten JSON",
    description: "Convert nested objects to dot-notation keys (e.g., {a:{b:1}} → {\"a.b\":1})",
    categories: ["json"],
    parameters: [],
    processingMode: "entire",
    execute: (input) => flattenJson(input),
    keywords: ["flat", "denormalize", "dot notation"],
    icon: "Minus",
    source: "format",
  },
  {
    id: "json.unflatten",
    name: "Unflatten JSON",
    description: "Convert dot-notation keys back to nested objects",
    categories: ["json"],
    parameters: [],
    processingMode: "entire",
    execute: (input) => unflattenJson(input),
    keywords: ["nest", "normalize", "expand"],
    icon: "Plus",
    source: "format",
  },
  {
    id: "json.removeEmpty",
    name: "Remove Empty Values",
    description: "Remove null, undefined, empty strings, and empty objects/arrays",
    categories: ["json", "filtering"],
    parameters: [],
    processingMode: "entire",
    execute: (input) => removeEmptyValues(input),
    keywords: ["clean", "strip", "null", "empty"],
    icon: "Eraser",
    source: "format",
  },
  {
    id: "json.removeComments",
    name: "Remove JSON Comments",
    description: "Remove // and /* */ style comments from JSON-like content",
    categories: ["json"],
    parameters: [],
    processingMode: "entire",
    execute: (input) => removeComments(input),
    keywords: ["clean", "strip", "comments", "jsonc"],
    icon: "MessageSquareOff",
    source: "format",
  },
  {
    id: "json.stringify",
    name: "Stringify JSON",
    description: "Wrap JSON in quotes as an escaped string",
    categories: ["json", "encoding"],
    parameters: [],
    processingMode: "entire",
    execute: (input) => stringifyJson(input),
    keywords: ["escape", "quote", "string"],
    icon: "Quote",
    source: "format",
  },
  {
    id: "json.unstringify",
    name: "Unstringify JSON",
    description: "Unwrap a stringified JSON back to normal JSON",
    categories: ["json", "encoding"],
    parameters: [],
    processingMode: "entire",
    execute: (input, _params, context) => {
      if (!isJsonStringLiteral(input)) {
        context.warn?.(
          "Input is not a JSON string, so there was nothing to unstringify. " +
            "If an earlier step returned an array (e.g. JSONPath), set its output to One Value Per Line.",
        );
      }
      return unstringifyJsonContent(input);
    },
    keywords: ["unescape", "unquote", "parse"],
    icon: "Ungroup",
    source: "format",
  },
  {
    id: "json.jsonpath",
    name: "JSONPath Query",
    description: "Extract values from JSON using a JSONPath expression (e.g. $.users[*].name)",
    categories: ["json", "filtering"],
    parameters: [
      {
        name: "path",
        label: "JSONPath Expression",
        type: "string",
        default: "$",
        required: true,
        description: "JSONPath expression to evaluate",
        placeholder: "e.g. $.store.book[*].author",
      },
      {
        name: "outputFormat",
        label: "Output Format",
        type: "select",
        default: "pretty",
        options: [
          { value: "pretty", label: "Pretty JSON" },
          { value: "compact", label: "Compact JSON" },
          { value: "lines", label: "One Value Per Line" },
        ],
      },
      {
        name: "indent",
        label: "Indent Size",
        type: "number",
        default: 2,
        min: 1,
        max: 8,
        description: "Spaces for Pretty JSON output",
      },
    ],
    processingMode: "entire",
    execute: (input, params, context) => {
      const path = (params.path as string) || "$";
      const outputFormat = (params.outputFormat as string) || "pretty";
      const indent = (params.indent as number) ?? 2;

      let json: unknown;
      try {
        json = parseRounded(input);
      } catch {
        throw new Error("Invalid JSON input");
      }

      if (findInexactNumbers(path).length > 0) context?.warn?.(ROUNDED_NUMBERS_WARNING);

      const syntaxError = findJsonPathSyntaxError(path);
      if (syntaxError) {
        throw new Error(`Invalid JSONPath "${path}": ${syntaxError}`);
      }

      let raw: unknown;
      try {
        raw = findInexactNumbers(input).length > 0 ? queryJsonPathExact(path, json, input) : JSONPath({ path, json });
      } catch (err) {
        throw new Error(
          `Invalid JSONPath "${path}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      // Normalize: real library wraps in array, mock may return raw value
      const results: unknown[] = Array.isArray(raw)
        ? raw
        : raw !== undefined && raw !== null
          ? [raw]
          : [];

      if (outputFormat === "lines") {
        return results
          .map(exactText)
          .join("\n");
      }

      const indentSize = outputFormat === "pretty" ? indent : undefined;
      return stringifyExact(results, indentSize);
    },
    keywords: ["jsonpath", "query", "filter", "extract", "jq", "select", "search"],
    icon: "Filter",
    source: "format",
  },
  {
    id: "json.pick",
    name: "Pick JSON Paths",
    description: "Extract a subset of a JSON object using comma-separated dot-notation paths",
    categories: ["json", "filtering", "privacy"],
    parameters: [
      {
        name: "paths",
        label: "Paths",
        type: "string",
        default: "",
        required: true,
        description: "Comma-separated paths such as user.name,user.email,meta.id",
        placeholder: "user.name,user.email,meta.id",
      },
      {
        name: "includeMissing",
        label: "Include Missing as Null",
        type: "boolean",
        default: false,
      },
      {
        name: "indent",
        label: "Indent Size",
        type: "number",
        default: 2,
        min: 0,
        max: 8,
      },
    ],
    processingMode: "entire",
    execute: (input, params) => {
      const paths = ((params.paths as string) ?? "")
        .split(",")
        .map((path) => path.trim())
        .filter(Boolean);
      const includeMissing = params.includeMissing ?? false;
      const indent = (params.indent as number) ?? 2;

      if (paths.length === 0) {
        throw new Error("At least one path is required");
      }

      const source = parseExact(input);
      const output: Record<string, unknown> = {};

      const readPath = (value: unknown, path: string): { found: boolean; value: unknown } => {
        const parts = path.split(".").filter(Boolean);
        let current = value;

        for (const part of parts) {
          if (!isSafeJsonObjectKey(part)) {
            return { found: false, value: undefined };
          }

          if (Array.isArray(current) && /^\d+$/.test(part)) {
            const index = Number(part);
            if (index >= current.length) return { found: false, value: undefined };
            current = current[index];
            continue;
          }

          if (
            current === null ||
            typeof current !== "object" ||
            !Object.prototype.hasOwnProperty.call(current, part)
          ) {
            return { found: false, value: undefined };
          }
          current = (current as Record<string, unknown>)[part];
        }

        return { found: true, value: current };
      };

      const writePath = (target: Record<string, unknown>, path: string, value: unknown): void => {
        const parts = path.split(".").filter(Boolean);
        if (parts.some((part) => !isSafeJsonObjectKey(part))) {
          return;
        }

        let current = target;

        parts.forEach((part, index) => {
          if (index === parts.length - 1) {
            current[part] = value;
            return;
          }
          if (current[part] === null || typeof current[part] !== "object" || Array.isArray(current[part])) {
            current[part] = {};
          }
          current = current[part] as Record<string, unknown>;
        });
      };

      paths.forEach((path) => {
        const result = readPath(source, path);
        if (result.found) {
          writePath(output, path, result.value);
        } else if (includeMissing) {
          writePath(output, path, null);
        }
      });

      return stringifyExact(output, indent === 0 ? undefined : indent);
    },
    keywords: ["pick", "select", "paths", "dot notation", "extract", "privacy", "scrub"],
    icon: "MousePointerClick",
    source: "format",
  },
  {
    id: "json.merge",
    name: "Merge JSON",
    description: "Deep merge a second JSON object into the input — nested objects are merged recursively; the second document wins on key conflicts",
    categories: ["json", "data"],
    parameters: [
      {
        name: "patch",
        label: "Second Document",
        type: "textarea",
        default: "{}",
        required: true,
        description: "JSON object to merge into the input",
        placeholder: '{"key": "value"}',
      },
      {
        name: "indent",
        label: "Indent Size",
        type: "number",
        default: 2,
        min: 1,
        max: 8,
      },
    ],
    processingMode: "entire",
    execute: (input, params) => {
      const base = parseExact(input);
      const patch = parseExact((params.patch as string) || "{}");
      const indent = (params.indent as number) ?? 2;

      return stringifyExact(deepMergeJsonValues(base, patch, "later").value, indent);
    },
    keywords: ["merge", "combine", "deep", "patch", "extend", "assign", "defaults", "mixin"],
    icon: "GitMerge",
    source: "format",
  },
  {
    id: "json.jmespath",
    name: "JMESPath Query",
    description: "Query and reshape JSON with a JMESPath expression (e.g. users[?age > `30`].{name: name, city: address.city})",
    categories: ["json", "filtering"],
    parameters: [
      {
        name: "query",
        label: "JMESPath Expression",
        type: "string",
        default: "",
        required: true,
        placeholder: "users[?active].name",
      },
      { name: "indent", label: "Indent Size", type: "number", default: 2, min: 0, max: 8 },
    ],
    execute: (input, params, context) => {
      const query = String(params.query ?? "").trim();
      if (!query) throw new Error("A JMESPath expression is required");
      const data = parseJsonInput(input);
      let result: unknown;
      try {
        result = searchJmespath(data, query);
      } catch (error) {
        // The parser throws a bare TypeError on some incomplete expressions
        const reason = error instanceof TypeError ? "syntax error" : (error as Error).message;
        throw new Error(`Invalid JMESPath expression: ${reason}`);
      }
      const { json, ambiguous } = stringifyRestored(result ?? null, input, Number(params.indent ?? 2));
      if (ambiguous) context?.warn?.(ROUNDED_NUMBERS_WARNING);
      return json;
    },
    keywords: ["jmespath", "query", "filter", "select", "projection", "aws"],
    icon: "Search",
    source: "format",
  },
  {
    id: "json.generate-schema",
    name: "Generate JSON Schema",
    description: "Infer a JSON Schema from sample JSON. Keys missing from some array items become optional.",
    categories: ["json", "conversion"],
    parameters: [
      { name: "indent", label: "Indent Size", type: "number", default: 2, min: 0, max: 8 },
    ],
    execute: (input, params) =>
      JSON.stringify(inferSchema(parseJsonInput(input)), null, Number(params.indent ?? 2)),
    keywords: ["schema", "json schema", "infer", "generate", "types", "contract"],
    icon: "FileJson",
    source: "format",
  },
  {
    id: "json.validate-schema",
    name: "Validate JSON Schema",
    description: "Check JSON against a JSON Schema and list every problem with its path",
    categories: ["json"],
    parameters: [
      {
        name: "schema",
        label: "JSON Schema",
        type: "textarea",
        default: "",
        required: true,
        placeholder: '{"type": "object", "required": ["id"]}',
      },
      {
        name: "output",
        label: "Output",
        type: "select",
        default: "summary",
        options: [
          { value: "summary", label: "Summary" },
          { value: "json", label: "JSON" },
          { value: "input", label: "The Input (fail if invalid)" },
        ],
        description: "Choose the input to stop the pipeline when the JSON does not match",
      },
    ],
    execute: (input, params, context) => {
      const data = parseJsonInput(input);
      const schemaText = String(params.schema ?? "");
      let schema: Schema;
      try {
        schema = parseRounded(schemaText) as Schema;
      } catch (error) {
        throw new Error(`The schema is not valid JSON: ${(error as Error).message}`);
      }
      const { valid, errors, unsupported } = validateSchema(data, schema);
      const warnings: string[] = [];
      if (unsupported.length > 0) warnings.push(`Not checked: ${unsupported.join(", ")}`);
      if (findInexactNumbers(input).length > 0 || findInexactNumbers(schemaText).length > 0) {
        warnings.push(ROUNDED_NUMBERS_WARNING);
      }
      if (warnings.length > 0) context?.warn?.(warnings.join(". "));

      const lines = errors.map(({ path, message }) => `${path} ${message}`);
      if (params.output === "json") return JSON.stringify({ valid, errors }, null, 2);
      if (params.output === "input") {
        if (!valid) throw new Error(`JSON does not match the schema: ${lines.join("; ")}`);
        return input;
      }
      return valid ? "Valid" : `Invalid (${errors.length} ${errors.length === 1 ? "error" : "errors"})\n${lines.join("\n")}`;
    },
    keywords: ["schema", "json schema", "validate", "check", "contract", "ajv"],
    icon: "CheckCircle",
    source: "format",
  },
];

// Self-register all operations
jsonOperations.forEach((op) => operationRegistry.register(op));

// Export for testing and direct access if needed
export { jsonOperations };
