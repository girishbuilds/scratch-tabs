import * as Papa from "papaparse";
import { OperationDefinition, ParameterDefinition } from "../types";
import { operationRegistry } from "../OperationRegistry";
import { parseExact, stringifyExact } from "../exactJson";

/**
 * Table Pipeline Operations
 *
 * JSON Lines conversion, and CSV column selection, renaming and grouping.
 */

const delimiterParameter: ParameterDefinition = {
  name: "delimiter",
  label: "Delimiter",
  type: "select",
  default: ",",
  options: [
    { value: ",", label: "Comma" },
    { value: "\t", label: "Tab" },
    { value: ";", label: "Semicolon" },
    { value: "|", label: "Pipe" },
  ],
};

interface Table {
  headers: string[];
  rows: string[][];
}

function parseTable(input: string, delimiter: string): Table {
  // Only blank lines may go: a leading tab is an empty first cell
  const text = input.replace(/^\uFEFF/, "").replace(/^(?: *\r?\n)+/, "").replace(/[\r\n]+$/, "");
  const { data } = Papa.parse<string[]>(text, { delimiter });
  if (!text.trim() || data.length === 0) throw new Error("The CSV is empty");
  const headers = data[0].map((header) => header.trim());
  // In a single column a blank line is a row with a blank cell
  const rows = data.slice(1).filter((row) => headers.length === 1 || row.length > 1 || row[0] !== "");
  return { headers, rows };
}

function formatTable({ headers, rows }: Table, delimiter: string): string {
  return Papa.unparse([headers, ...rows], {
    delimiter,
    newline: "\n",
    // Readers skip empty lines, so write a lone blank cell as ""
    quotes: (value) => headers.length === 1 && value === "",
  });
}

/** Find a column by header name, or by its 0-based position. */
function findColumn(headers: string[], spec: string): number {
  const byName = headers.indexOf(spec);
  if (byName !== -1) return byName;
  if (/^\d+$/.test(spec) && Number(spec) < headers.length) return Number(spec);
  throw new Error(`Column "${spec}" not found. Columns: ${headers.join(", ")}`);
}

/** Split a list on a character. Quoted names may contain it. */
function splitOutsideQuotes(text: string, separator: string): string[] {
  const parts = [""];
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (ch === separator && !quoted) parts.push("");
    else parts[parts.length - 1] += ch;
  }
  return parts.map((part) => part.trim());
}

function unquote(name: string): string {
  return /^".*"$/s.test(name) ? name.slice(1, -1).replace(/""/g, '"') : name;
}

function splitList(value: unknown): string[] {
  return splitOutsideQuotes(String(value ?? ""), ",").filter(Boolean).map(unquote);
}

/** An exact decimal: digits / 10^scale */
interface Decimal {
  digits: bigint;
  scale: number;
}

/** Read a plain number, or null for blanks and other text. */
function toDecimal(cell: string): Decimal | null {
  const match = cell.trim().match(/^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d{1,3}))?$/i);
  if (!match || !(match[2] || match[3])) return null;
  const [, sign, whole, fraction = "", exponent = "0"] = match;
  const digits = BigInt(`${whole}${fraction}`) * (sign === "-" ? -1n : 1n);
  const scale = fraction.length - Number(exponent);
  return scale >= 0 ? { digits, scale } : { digits: digits * 10n ** BigInt(-scale), scale: 0 };
}

function atScale({ digits, scale }: Decimal, target: number): bigint {
  return digits * 10n ** BigInt(target - scale);
}

function add(a: Decimal, b: Decimal): Decimal {
  const scale = Math.max(a.scale, b.scale);
  return { digits: atScale(a, scale) + atScale(b, scale), scale };
}

function isLess(a: Decimal, b: Decimal): boolean {
  const scale = Math.max(a.scale, b.scale);
  return atScale(a, scale) < atScale(b, scale);
}

function formatDecimal({ digits, scale }: Decimal): string {
  const text = String(digits < 0n ? -digits : digits).padStart(scale + 1, "0");
  const point = text.length - scale;
  const fraction = text.slice(point).replace(/0+$/, "");
  return `${digits < 0n ? "-" : ""}${text.slice(0, point)}${fraction && `.${fraction}`}`;
}

/** Decimal places added when an average does not come out even */
const AVERAGE_PLACES = 12;

const AGGREGATES: Record<string, (values: Decimal[]) => Decimal> = {
  sum: (values) => values.reduce(add),
  average: (values) => {
    const total = values.reduce(add);
    const count = BigInt(values.length);
    const scaled = total.digits * 10n ** BigInt(AVERAGE_PLACES);
    const half = scaled < 0n ? -count : count;
    return { digits: (scaled * 2n + half) / (count * 2n), scale: total.scale + AVERAGE_PLACES };
  },
  min: (values) => values.reduce((a, b) => (isLess(b, a) ? b : a)),
  max: (values) => values.reduce((a, b) => (isLess(a, b) ? b : a)),
};

export const tableOperations: OperationDefinition[] = [
  // === JSON LINES ===
  {
    id: "jsonl.to-json",
    name: "JSON Lines to JSON",
    description: "Combine JSON Lines (NDJSON), one value per line, into a JSON array",
    categories: ["conversion", "json"],
    parameters: [
      { name: "indent", label: "Indent Size", type: "number", default: 2, min: 0, max: 8 },
      {
        name: "skipInvalid",
        label: "Skip Invalid Lines",
        type: "boolean",
        default: false,
        description: "Leave out lines that are not JSON instead of stopping",
      },
    ],
    lineBased: true,
    execute: (input, params, context) => {
      const values: unknown[] = [];
      let skipped = 0;
      input.replace(/^\uFEFF/, "").split("\n").forEach((line, index) => {
        if (!line.trim()) return;
        try {
          values.push(parseExact(line));
        } catch (error) {
          if (!params.skipInvalid) {
            throw new Error(`Line ${index + 1} is not valid JSON: ${(error as Error).message}`);
          }
          skipped++;
        }
      });
      if (skipped > 0) context?.warn?.(`Skipped ${skipped} invalid ${skipped === 1 ? "line" : "lines"}`);
      return stringifyExact(values, Number(params.indent ?? 2));
    },
    keywords: ["jsonl", "ndjson", "json lines", "newline delimited", "array", "logs"],
    source: "core",
  },
  {
    id: "json.to-jsonl",
    name: "JSON to JSON Lines",
    description: "Write each item of a JSON array on its own line (NDJSON)",
    categories: ["conversion", "json"],
    parameters: [],
    execute: (input) => {
      let data: unknown;
      try {
        data = parseExact(input);
      } catch (error) {
        throw new Error(`Invalid JSON: ${(error as Error).message}`);
      }
      return (Array.isArray(data) ? data : [data]).map((item) => stringifyExact(item)).join("\n");
    },
    keywords: ["jsonl", "ndjson", "json lines", "newline delimited", "bigquery"],
    source: "core",
  },

  // === CSV ===
  {
    id: "csv.select-columns",
    name: "Select CSV Columns",
    description: "Keep, reorder or drop CSV columns by name or position",
    categories: ["filtering", "utilities"],
    parameters: [
      {
        name: "columns",
        label: "Columns",
        type: "string",
        default: "",
        required: true,
        placeholder: "email, name",
        description: "Header names or 0-based positions, in the order you want them",
      },
      {
        name: "mode",
        label: "Mode",
        type: "select",
        default: "keep",
        options: [
          { value: "keep", label: "Keep these columns" },
          { value: "drop", label: "Drop these columns" },
        ],
      },
      delimiterParameter,
    ],
    execute: (input, params) => {
      if (!input.trim()) return "";
      const delimiter = String(params.delimiter ?? ",");
      const { headers, rows } = parseTable(input, delimiter);
      const chosen = splitList(params.columns).map((column) => findColumn(headers, column));
      if (chosen.length === 0) throw new Error("Enter at least one column");
      const columns = params.mode === "drop" ? headers.map((_, i) => i).filter((i) => !chosen.includes(i)) : chosen;
      const pick = (row: string[]) => columns.map((i) => row[i] ?? "");
      return formatTable({ headers: pick(headers), rows: rows.map(pick) }, delimiter);
    },
    keywords: ["csv", "select", "columns", "keep", "drop", "remove", "reorder", "cut"],
    source: "core",
  },
  {
    id: "csv.rename-columns",
    name: "Rename CSV Columns",
    description: "Change the header names of a CSV",
    categories: ["conversion", "utilities"],
    parameters: [
      {
        name: "names",
        label: "New Names",
        type: "string",
        default: "",
        required: true,
        placeholder: "id=user_id, mail=email",
        description: "Pairs of old=new, separated by commas",
      },
      delimiterParameter,
    ],
    execute: (input, params) => {
      if (!input.trim()) return "";
      const delimiter = String(params.delimiter ?? ",");
      const { headers, rows } = parseTable(input, delimiter);
      const renamed = [...headers];
      const pairs = splitOutsideQuotes(String(params.names ?? ""), ",").filter(Boolean);
      if (pairs.length === 0) throw new Error("Enter at least one name to change, such as id=user_id");
      for (const pair of pairs) {
        const [from, ...rest] = splitOutsideQuotes(pair, "=");
        const name = unquote(rest.join("="));
        if (!from || !name) throw new Error(`"${pair}" is not in the form old=new`);
        renamed[findColumn(headers, unquote(from))] = name;
      }
      return formatTable({ headers: renamed, rows }, delimiter);
    },
    keywords: ["csv", "rename", "header", "columns", "map"],
    source: "core",
  },
  {
    id: "csv.group-by",
    name: "Group CSV Rows",
    description: "Group rows by one or more columns and count, sum, average, or find the minimum or maximum",
    categories: ["utilities"],
    parameters: [
      {
        name: "groupBy",
        label: "Group By",
        type: "string",
        default: "",
        required: true,
        placeholder: "country, status",
      },
      {
        name: "aggregate",
        label: "Calculate",
        type: "select",
        default: "count",
        options: [
          { value: "count", label: "Count" },
          { value: "sum", label: "Sum" },
          { value: "average", label: "Average" },
          { value: "min", label: "Minimum" },
          { value: "max", label: "Maximum" },
        ],
      },
      {
        name: "column",
        label: "Of Column",
        type: "string",
        default: "",
        placeholder: "amount",
        description: "The number column to calculate. Not needed for Count.",
      },
      delimiterParameter,
    ],
    execute: (input, params, context) => {
      if (!input.trim()) return "";
      const delimiter = String(params.delimiter ?? ",");
      const { headers, rows } = parseTable(input, delimiter);
      const keys = splitList(params.groupBy).map((column) => findColumn(headers, column));
      if (keys.length === 0) throw new Error("Enter at least one column to group by");

      const groups = new Map<string, { labels: string[]; rows: string[][] }>();
      for (const row of rows) {
        const labels = keys.map((i) => row[i] ?? "");
        const id = JSON.stringify(labels);
        const group = groups.get(id) ?? { labels, rows: [] };
        group.rows.push(row);
        groups.set(id, group);
      }

      const aggregate = String(params.aggregate ?? "count");
      const labels = keys.map((i) => headers[i]);
      if (aggregate === "count") {
        const counted = [...groups.values()].map((g) => [...g.labels, String(g.rows.length)]);
        return formatTable({ headers: [...labels, "count"], rows: counted }, delimiter);
      }

      const calculate = AGGREGATES[aggregate];
      if (!calculate) throw new Error(`Unknown calculation: ${aggregate}`);
      const spec = String(params.column ?? "").trim();
      if (!spec) throw new Error("Choose the column to calculate");
      const column = findColumn(headers, spec);
      let ignored = 0;
      const calculated = [...groups.values()].map((group) => {
        const values: Decimal[] = [];
        for (const row of group.rows) {
          const value = toDecimal(row[column] ?? "");
          if (value !== null) values.push(value);
          else if (row[column]?.trim()) ignored++;
        }
        return [...group.labels, values.length > 0 ? formatDecimal(calculate(values)) : ""];
      });
      if (ignored > 0) {
        context?.warn?.(`Ignored ${ignored} ${ignored === 1 ? "value that is" : "values that are"} not a number`);
      }
      return formatTable({ headers: [...labels, `${aggregate}_${headers[column]}`], rows: calculated }, delimiter);
    },
    keywords: ["csv", "group", "aggregate", "pivot", "sum", "count", "average", "total"],
    source: "core",
  },
];

// Self-register all operations
tableOperations.forEach((op) => operationRegistry.register(op));
