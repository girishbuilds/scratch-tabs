import type { Pointers } from "json-source-map";

/**
 * Returns the dot/bracket path (e.g. `users[0].name`) of the deepest node that
 * covers `offset`, or "" when the offset is only inside the document root.
 */
export function findPathAtOffset(data: unknown, pointers: Pointers, offset: number): string {
  let deepest = "";
  let deepestStart = -1;

  for (const pointer in pointers) {
    const { key, value, valueEnd } = pointers[pointer];
    const start = (key ?? value).pos;
    if (pointer && start <= offset && offset <= valueEnd.pos && start > deepestStart) {
      deepest = pointer;
      deepestStart = start;
    }
  }

  let current = data as Record<string, unknown> | undefined;
  let path = "";
  for (const token of deepest.split("/").slice(1)) {
    const segment = token.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(current)) path += `[${segment}]`;
    else path += path ? `.${segment}` : segment;
    current = current?.[segment] as Record<string, unknown> | undefined;
  }
  return path;
}
