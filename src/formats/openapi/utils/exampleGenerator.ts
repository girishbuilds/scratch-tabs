import { OpenApiSchema, OpenApiSchemaProperty } from "./openApiTypes";
import { getLocalRefName, resolveLocalRef } from "./refResolver";

const MAX_REF_DEPTH = 8;

function schemaByName(schemas: OpenApiSchema[], name: string | undefined): OpenApiSchema | undefined {
  return name ? schemas.find((schema) => schema.name === name) : undefined;
}

function sampleForType(type: string | undefined): unknown {
  if (type === "integer" || type === "number") return 0;
  if (type === "boolean") return true;
  if (type === "array") return [];
  if (type === "object") return {};
  return "string";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Builds a sample value from a schema as written in the document, following local $refs.
 * Values the author supplied (example, default, const, enum) win over placeholders.
 */
export function sampleFromRawSchema(
  root: unknown,
  schema: unknown,
  seen: ReadonlySet<string> = new Set(),
  depth = 0,
): unknown {
  if (!isRecord(schema)) return "string";
  if (depth > MAX_REF_DEPTH) return "<max-depth>";

  const next = (child: unknown, refs: ReadonlySet<string> = seen) =>
    sampleFromRawSchema(root, child, refs, depth + 1);

  if (typeof schema.$ref === "string") {
    const name = getLocalRefName(schema.$ref) ?? schema.$ref;
    if (seen.has(schema.$ref)) return `<recursive ${name}>`;
    const target = resolveLocalRef(root, schema.$ref);
    if (target === undefined) return `<${name}>`;
    return next(target, new Set(seen).add(schema.$ref));
  }

  if (schema.example !== undefined) return schema.example;
  if (Array.isArray(schema.examples) && schema.examples.length) return schema.examples[0];
  if (schema.default !== undefined) return schema.default;
  if (schema.const !== undefined) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];

  if (Array.isArray(schema.allOf)) {
    const { allOf, ...own } = schema;
    const parts = [...allOf, ...(own.properties ? [own] : [])].map((part) => next(part));
    return parts.every(isRecord) ? Object.assign({}, ...parts) : parts[0];
  }

  const alternatives = schema.oneOf ?? schema.anyOf;
  if (Array.isArray(alternatives) && alternatives.length && !schema.properties) {
    return next(alternatives[0]);
  }

  const type = Array.isArray(schema.type) ? schema.type.find((item) => item !== "null") : schema.type;

  if (type === "array" || schema.items) return [next(schema.items)];

  if (type === "object" || isRecord(schema.properties)) {
    const properties = isRecord(schema.properties) ? schema.properties : {};
    return Object.fromEntries(
      Object.entries(properties)
        // readOnly fields are set by the server, so they do not belong in a request
        .filter(([, property]) => !(isRecord(property) && property.readOnly === true))
        .map(([name, property]) => [name, next(property)]),
    );
  }

  return sampleForType(typeof type === "string" ? type : undefined);
}

function sampleForProperty(
  property: OpenApiSchemaProperty,
  schemas: OpenApiSchema[],
  seen: Set<string>,
  depth: number,
): unknown {
  if (property.enumValues?.length) return property.enumValues[0];

  if (property.ref) {
    return sampleForSchemaName(property.ref, schemas, seen, depth + 1);
  }

  if (property.type === "array") {
    if (property.itemsRef) {
      return [sampleForSchemaName(property.itemsRef, schemas, seen, depth + 1)];
    }
    return [sampleForType(property.itemsType)];
  }

  return sampleForType(property.type);
}

export function sampleForSchemaName(
  name: string,
  schemas: OpenApiSchema[],
  seen = new Set<string>(),
  depth = 0,
): unknown {
  const schema = schemaByName(schemas, name);
  if (!schema) return `<${name}>`;
  return sampleForSchema(schema, schemas, seen, depth);
}

export function sampleForSchema(
  schema: OpenApiSchema,
  schemas: OpenApiSchema[],
  seen = new Set<string>(),
  depth = 0,
): unknown {
  if (seen.has(schema.name)) return `<recursive ${schema.name}>`;
  if (depth > MAX_REF_DEPTH) return `<max-depth ${schema.name}>`;

  const nextSeen = new Set(seen);
  nextSeen.add(schema.name);

  if (schema.enumValues?.length) return schema.enumValues[0];

  if (schema.type === "array") {
    if (schema.itemsRef) {
      return [sampleForSchemaName(schema.itemsRef, schemas, nextSeen, depth + 1)];
    }
    return [sampleForType(schema.itemsType)];
  }

  if (schema.type === "boolean") return true;
  if (schema.type === "integer" || schema.type === "number") return 0;

  if (schema.type === "object" || schema.properties.length > 0) {
    return Object.fromEntries(
      schema.properties.map((property) => [
        property.name,
        sampleForProperty(property, schemas, nextSeen, depth),
      ]),
    );
  }

  return "string";
}
