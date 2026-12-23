/**
 * JSON Schema inference and validation for pipelines.
 *
 * jsonSchema.ts serves the smart view's quick structure check and knows only
 * types and required keys. A pipeline step has to be trusted on its own, so the
 * validator here covers the common draft 2020-12 keywords and reports the ones
 * it does not know instead of quietly passing them.
 */

export type Schema = boolean | { [keyword: string]: unknown };
type SchemaObject = { [keyword: string]: unknown };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const own = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);

// ─── Inference ───────────────────────────────────────────────────────────────

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

/** Schema that fits every sample. Keys missing from some samples are optional. */
function inferFrom(samples: unknown[]): SchemaObject {
  const types = new Set(samples.map(typeOf));
  if (types.has("number")) types.delete("integer");
  const typeList = [...types];
  const schema: SchemaObject = { type: typeList.length === 1 ? typeList[0] : typeList };

  const objects = samples.filter(isObject);
  if (objects.length > 0) {
    const keys = [...new Set(objects.flatMap(Object.keys))];
    schema.properties = Object.fromEntries(
      keys.map((key) => [key, inferFrom(objects.filter((o) => own(o, key)).map((o) => o[key]))]),
    );
    const required = keys.filter((key) => objects.every((o) => own(o, key)));
    if (required.length > 0) schema.required = required;
  }

  const items = samples.filter(Array.isArray).flat();
  if (items.length > 0) schema.items = inferFrom(items);
  return schema;
}

export function inferSchema(value: unknown): SchemaObject {
  return { $schema: "https://json-schema.org/draft/2020-12/schema", ...inferFrom([value]) };
}

// ─── Validation ──────────────────────────────────────────────────────────────

const ANNOTATIONS = new Set([
  "$schema", "$id", "$anchor", "$comment", "$defs", "definitions", "title", "description",
  "default", "examples", "deprecated", "readOnly", "writeOnly",
]);

function isDate(text: string): boolean {
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

/** RFC 3339, which allows second 60 for leap seconds */
const TIME = /^([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?(z|[+-]([01]\d|2[0-3]):[0-5]\d)$/i;

const matches = (pattern: RegExp) => (text: string) => pattern.test(text);

const FORMATS: Record<string, (text: string) => boolean> = {
  email: matches(/^[^\s@]+@[^\s@]+\.[^\s@]+$/),
  date: isDate,
  time: matches(TIME),
  "date-time": (text) => /^.{10}t/i.test(text) && isDate(text.slice(0, 10)) && TIME.test(text.slice(11)),
  uuid: matches(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i),
  uri: matches(/^[a-z][a-z0-9+.-]*:\S+$/i),
  ipv4: matches(/^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/),
};

/** Text that is equal for equal JSON values, whatever the key order */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join()}]`;
  if (!isObject(value)) return JSON.stringify(value);
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join()}}`;
}

function findAnchor(node: unknown, name: string): Schema | undefined {
  if (typeof node !== "object" || node === null) return undefined;
  if (own(node, "$anchor") && (node as SchemaObject).$anchor === name) return node as Schema;
  for (const child of Object.values(node)) {
    const found = findAnchor(child, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

function resolveRef(root: Schema, ref: string): Schema {
  if (!ref.startsWith("#")) throw new Error(`Only local references are supported, not "${ref}"`);
  if (/^#[^/]/.test(ref)) {
    const anchored = findAnchor(root, ref.slice(1));
    if (anchored === undefined) throw new Error(`Schema reference "${ref}" was not found`);
    return anchored;
  }
  let target: unknown = root;
  for (const part of decodeURIComponent(ref.slice(1)).split("/").slice(1)) {
    const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
    if (typeof target !== "object" || target === null || !own(target, key)) {
      throw new Error(`Schema reference "${ref}" was not found`);
    }
    target = (target as Record<string, unknown>)[key];
  }
  return target as Schema;
}

export interface SchemaValidation {
  valid: boolean;
  errors: { path: string; message: string }[];
  /** Keywords in the schema that were not checked */
  unsupported: string[];
}

export function validateSchema(value: unknown, root: Schema): SchemaValidation {
  const unsupported = new Set<string>();

  function check(value: unknown, schema: Schema, path: string, depth: number): SchemaValidation["errors"] {
    if (depth > 200) throw new Error("Schema is nested too deeply or refers to itself");
    if (schema === true) return [];
    if (schema === false) return [{ path, message: "is not allowed" }];
    if (!isObject(schema)) throw new Error("A schema must be an object, true or false");

    const errors: SchemaValidation["errors"] = [];
    const fail = (message: string, at = path) => errors.push({ path: at, message });
    const descend = (child: unknown, childSchema: unknown, at = path) =>
      check(child, childSchema as Schema, at, depth + 1).forEach((error) => errors.push(error));
    const passes = (childSchema: unknown) => check(value, childSchema as Schema, path, depth + 1).length === 0;
    const has = (keyword: string) => own(schema, keyword);
    const limit = (keyword: string, actual: number, ok: (limit: number) => boolean, text: string) => {
      const max = schema[keyword];
      if (typeof max === "number" && !ok(max)) fail(`${text} ${max} (found ${actual})`);
    };

    for (const [keyword, arg] of Object.entries(schema)) {
      switch (keyword) {
        case "$ref": descend(value, resolveRef(root, String(arg))); break;
        case "type": {
          const allowed = [arg].flat() as string[];
          const actual = typeOf(value);
          if (!allowed.includes(actual) && !(actual === "integer" && allowed.includes("number"))) {
            fail(`must be ${allowed.join(" or ")}, not ${actual}`);
          }
          break;
        }
        case "enum":
          if (!(arg as unknown[]).some((option) => canonical(option) === canonical(value))) {
            fail(`must be one of ${(arg as unknown[]).map((option) => JSON.stringify(option)).join(", ")}`);
          }
          break;
        case "const": if (canonical(arg) !== canonical(value)) fail(`must be ${JSON.stringify(arg)}`); break;
        case "allOf": (arg as unknown[]).forEach((option) => descend(value, option)); break;
        case "anyOf": if (!(arg as unknown[]).some(passes)) fail("must match at least one of anyOf"); break;
        case "oneOf": {
          const matches = (arg as unknown[]).filter(passes).length;
          if (matches !== 1) fail(`must match exactly one of oneOf (matched ${matches})`);
          break;
        }
        case "not": if (passes(arg)) fail("must not match the schema in not"); break;
        case "if":
          if (passes(arg)) { if (has("then")) descend(value, schema.then); }
          else if (has("else")) descend(value, schema.else);
          break;
        case "then": case "else": break;
        // Checked below, once the type of the value is known
        case "properties": case "patternProperties": case "additionalProperties": case "required":
        case "propertyNames": case "minProperties": case "maxProperties":
        case "items": case "prefixItems": case "contains": case "minContains": case "maxContains": case "minItems": case "maxItems": case "uniqueItems":
        case "minLength": case "maxLength": case "pattern":
        case "minimum": case "maximum": case "exclusiveMinimum": case "exclusiveMaximum": case "multipleOf":
          break;
        case "format": if (!own(FORMATS, String(arg))) unsupported.add(`format "${arg}"`); break;
        default: if (!ANNOTATIONS.has(keyword)) unsupported.add(keyword);
      }
    }

    if (isObject(value)) {
      const properties = (schema.properties ?? {}) as Record<string, unknown>;
      const patterns = Object.entries((schema.patternProperties ?? {}) as Record<string, unknown>).map(
        ([pattern, child]) => [new RegExp(pattern, "u"), child] as const,
      );
      const keys = Object.keys(value);
      for (const key of (schema.required ?? []) as string[]) {
        if (!own(value, key)) fail(`is missing required property "${key}"`);
      }
      limit("minProperties", keys.length, (n) => keys.length >= n, "must have at least this many properties:");
      limit("maxProperties", keys.length, (n) => keys.length <= n, "must have at most this many properties:");
      for (const key of keys) {
        const at = /^[A-Za-z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
        const matching = patterns.filter(([pattern]) => pattern.test(key));
        matching.forEach(([, child]) => descend(value[key], child, at));
        if (own(properties, key)) descend(value[key], properties[key], at);
        else if (matching.length === 0 && has("additionalProperties")) {
          if (schema.additionalProperties === false) fail("is not an allowed property", at);
          else descend(value[key], schema.additionalProperties, at);
        }
        if (has("propertyNames")) descend(key, schema.propertyNames, at);
      }
    }

    if (Array.isArray(value)) {
      // Before draft 2020-12 a list of schemas was written in items
      const oldTuple = Array.isArray(schema.items);
      const prefix = ((oldTuple ? schema.items : schema.prefixItems) ?? []) as unknown[];
      const rest = oldTuple ? schema.additionalItems : schema.items;
      if (oldTuple) unsupported.delete("additionalItems");
      value.forEach((item, index) => {
        const itemSchema = index < prefix.length ? prefix[index] : rest;
        if (itemSchema !== undefined) descend(item, itemSchema, `${path}[${index}]`);
      });
      limit("minItems", value.length, (n) => value.length >= n, "must have at least this many items:");
      limit("maxItems", value.length, (n) => value.length <= n, "must have at most this many items:");
      if (schema.uniqueItems === true && new Set(value.map(canonical)).size !== value.length) {
        fail("must not contain duplicate items");
      }
      if (has("contains")) {
        const found = value.filter((item) => check(item, schema.contains as Schema, path, depth + 1).length === 0).length;
        const least = typeof schema.minContains === "number" ? schema.minContains : 1;
        if (found < least) {
          fail(least === 1 ? "must contain a matching item" : `must contain at least ${least} matching items (found ${found})`);
        }
        limit("maxContains", found, (n) => found <= n, "must contain at most this many matching items:");
      }
    }

    if (typeof value === "string") {
      const length = [...value].length;
      limit("minLength", length, (n) => length >= n, "must be at least this long:");
      limit("maxLength", length, (n) => length <= n, "must be at most this long:");
      if (has("pattern") && !new RegExp(String(schema.pattern), "u").test(value)) {
        fail(`must match the pattern ${schema.pattern}`);
      }
      const format = String(schema.format);
      if (has("format") && own(FORMATS, format) && !FORMATS[format](value)) fail(`must be a valid ${format}`);
    }

    if (typeof value === "number") {
      // In draft-04 exclusiveMinimum: true makes minimum itself too low
      const noMinimum = schema.exclusiveMinimum === true;
      const noMaximum = schema.exclusiveMaximum === true;
      limit("minimum", value, (n) => (noMinimum ? value > n : value >= n), noMinimum ? "must be greater than" : "must be at least");
      limit("maximum", value, (n) => (noMaximum ? value < n : value <= n), noMaximum ? "must be less than" : "must be at most");
      limit("exclusiveMinimum", value, (n) => value > n, "must be greater than");
      limit("exclusiveMaximum", value, (n) => value < n, "must be less than");
      const step = schema.multipleOf;
      if (typeof step === "number" && Math.abs(value / step - Math.round(value / step)) > 1e-9) {
        fail(`must be a multiple of ${step}`);
      }
    }
    return errors;
  }

  const errors = check(value, root, "$", 0);
  return { valid: errors.length === 0, errors, unsupported: [...unsupported] };
}
