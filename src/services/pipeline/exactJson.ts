/**
 * JSON that keeps numbers a JavaScript number cannot hold, such as 64-bit IDs.
 *
 * Those literals are parsed as marked strings and unmarked when written back.
 */

const MARK = "\u0000number:";

/** Where the string opening at `start` ends. A regex overflows on strings of several MB. */
function endOfString(json: string, start: number): number {
  let quote = json.indexOf('"', start + 1);
  while (quote !== -1) {
    let slashes = 0;
    while (json[quote - 1 - slashes] === "\\") slashes++;
    if (slashes % 2 === 0) return quote + 1;
    quote = json.indexOf('"', quote + 1);
  }
  return json.length;
}

/** Replace the number literals in JSON text, leaving strings and keys alone */
function replaceNumbers(json: string, replace: (literal: string) => string): string {
  const token = /"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  const parts: string[] = [];
  let copied = 0;
  for (let match = token.exec(json); match; match = token.exec(json)) {
    const literal = match[0];
    if (literal === '"') {
      token.lastIndex = endOfString(json, match.index);
      continue;
    }
    const replacement = replace(literal);
    if (replacement === literal) continue;
    parts.push(json.slice(copied, match.index), replacement);
    copied = token.lastIndex;
  }
  return parts.join("") + json.slice(copied);
}

function numberLiterals(json: string): string[] {
  const literals: string[] = [];
  replaceNumbers(json, (literal) => {
    literals.push(literal);
    return literal;
  });
  return literals;
}

/** The digits of a number without sign, point, padding or exponent */
function significantDigits(literal: string): string {
  return literal.replace(/[eE].*$/, "").replace(/[-.]/g, "").replace(/^0+|0+$/g, "");
}

function isExact(literal: string): boolean {
  const digits = significantDigits(literal);
  if (digits.length <= 15 && !/[eE]/.test(literal)) return true;
  const value = Number(literal);
  if (!Number.isFinite(value)) return false;
  if (/^-?\d+$/.test(literal)) return BigInt(literal) === BigInt(value);
  return digits === "" || (value !== 0 && significantDigits(String(value)) === digits);
}

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, "");
}

/** True for a JSON number literal that would change when read as a JavaScript number */
export function isInexactNumber(text: string): boolean {
  return /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(text) && !isExact(text);
}

/** Literals in the text that would change when read as JavaScript numbers */
export function findInexactNumbers(text: string): string[] {
  return numberLiterals(text).filter((literal) => !isExact(literal));
}

/** Parse JSON. Write the result with stringifyExact, not JSON.stringify. */
export function parseExact(text: string): unknown {
  const json = stripBom(text);
  // Parse the original first, so that errors point at the right place
  const value: unknown = JSON.parse(json);
  if (findInexactNumbers(json).length === 0) return value;
  return JSON.parse(
    replaceNumbers(json, (literal) => (isExact(literal) ? literal : JSON.stringify(MARK + literal))),
  );
}

/** Numeric text as a number, or marked when a number cannot hold it. */
export function parseNumberExact(literal: string): number | string {
  return isInexactNumber(literal) ? MARK + literal : Number(literal);
}

/** True for numbers from parseExact, including the marked ones */
export function isNumber(value: unknown): boolean {
  return typeof value === "number" || (typeof value === "string" && value.startsWith(MARK));
}

/** Turn marked numbers in serialized JSON, YAML or TOML into plain ones. Object keys stay strings. */
export function unmarkNumbers(text: string, write = (literal: string) => literal): string {
  return text.replace(/"\\(?:u0000|0)number:([^"]*)"(\s*:)?/g, (_match, literal: string, colon?: string) =>
    colon ? `"${literal}"${colon}` : write(literal),
  );
}

export function stringifyExact(value: unknown, indent?: number): string {
  const json = JSON.stringify(value, null, indent);
  return json && unmarkNumbers(json);
}

/** Like String(), for a value from parseExact. Objects are written as JSON. */
export function exactText(value: unknown): string {
  if (typeof value === "object" && value !== null) return stringifyExact(value);
  const text = String(value);
  return text.startsWith(MARK) ? text.slice(MARK.length) : text;
}

/** Parse JSON to ordinary values, for code that has to calculate with them. */
export function parseRounded(text: string): unknown {
  return JSON.parse(stripBom(text));
}

/**
 * Write a result calculated from rounded numbers, putting back the original
 * digits where only one number in the source can have produced them.
 */
export function stringifyRestored(value: unknown, source: string, indent?: number): { json: string; ambiguous: boolean } {
  const originals = new Map<number, Set<string>>();
  for (const literal of findInexactNumbers(source)) {
    const rounded = Number(literal);
    originals.set(rounded, (originals.get(rounded) ?? new Set()).add(literal));
  }
  if (originals.size === 0) return { json: JSON.stringify(value, null, indent), ambiguous: false };

  // An exact number can also equal a rounded one
  for (const literal of numberLiterals(source)) {
    originals.get(Number(literal))?.add(literal);
  }
  let ambiguous = false;
  const restore = (item: unknown): unknown => {
    if (typeof item === "number" && originals.has(item)) {
      const literals = [...originals.get(item)!];
      if (literals.length === 1) return MARK + literals[0];
      ambiguous = true;
    }
    if (Array.isArray(item)) return item.map(restore);
    if (typeof item === "object" && item !== null) {
      return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, restore(child)]));
    }
    return item;
  };
  return { json: stringifyExact(restore(value), indent), ambiguous };
}

export const ROUNDED_NUMBERS_WARNING =
  "Some numbers are too large to compare exactly and were rounded to about 16 digits";
