interface PythonClass {
  className: string;
  code: string;
}

function toPascalCase(str: string): string {
  return str
    .split(/[^a-zA-Z0-9]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join("");
}

function getPythonType(value: unknown): string {
  if (value === null) return "None";
  switch (typeof value) {
    case "string":
      return "str";
    case "number":
      return Number.isInteger(value) ? "int" : "float";
    case "boolean":
      return "bool";
    default:
      return "Any";
  }
}

function generateDocstring(
  className: string,
  properties: { name: string; type: string }[],
): string {
  return `"""
${className} class.

Attributes:
${properties.map((prop) => `    ${prop.name} (${prop.type})`).join("\n")}
"""`;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Combines array items so fields that only some of them have are kept. */
function mergeObjects(objects: Record<string, unknown>[]): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  objects.forEach((object) => {
    Object.entries(object).forEach(([key, value]) => {
      if (merged[key] === undefined || merged[key] === null) merged[key] = value;
    });
  });
  return merged;
}

/** Each class is returned as a standalone file (`<ClassName>.py`) with its imports. */
export function generatePythonClasses(
  json: unknown,
  rootClassName: string = "Root",
): PythonClass[] {
  const classes: PythonClass[] = [];
  const processedTypes = new Set<string>();

  function generateClass(obj: object, className: string, ancestors: string[]) {
    if (processedTypes.has(className)) return;
    processedTypes.add(className);

    const nestedObjects: Array<{ obj: object; className: string }> = [];
    const imports = new Set<string>();
    // Classes that also import this one: importing them at runtime would be circular
    const typingImports = new Set<string>();

    function annotate(value: unknown, key: string): string {
      if (Array.isArray(value)) {
        if (value.length === 0) return "list";
        const objects = value.filter(isPlainObject);
        const element = objects.length > 0 ? mergeObjects(objects) : value[0];
        return `list[${annotate(element, key)}]`;
      }
      if (!isPlainObject(value)) return getPythonType(value);

      const name = toPascalCase(key);
      nestedObjects.push({ obj: value, className: name });
      if (name === className) return `"${name}"`;
      if (ancestors.includes(name)) {
        typingImports.add(name);
        return `"${name}"`;
      }
      imports.add(name);
      return name;
    }

    const properties = Object.entries(obj).map(([key, value]) => ({
      name: key,
      type: annotate(value, key),
    }));

    const importLine = (name: string) => `from ${name} import ${name}`;
    const header = [
      "from dataclasses import dataclass",
      `from typing import ${typingImports.size ? "TYPE_CHECKING, " : ""}List, Optional, Any`,
      ...(imports.size ? ["", ...[...imports].map(importLine)] : []),
      ...(typingImports.size
        ? ["", "if TYPE_CHECKING:", ...[...typingImports].map((name) => `    ${importLine(name)}`)]
        : []),
    ].join("\n");

    const classCode = `${header}

@dataclass
class ${className}:
    ${generateDocstring(className, properties)}
    ${properties.map((prop) => `${prop.name}: ${prop.type}`).join("\n    ")}`;

    classes.push({ className, code: classCode });

    nestedObjects.forEach((nested) => {
      generateClass(nested.obj, nested.className, [...ancestors, className]);
    });
  }

  generateClass(Object(json), rootClassName, []);
  return classes;
}
