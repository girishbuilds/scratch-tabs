import { describe, it, expect, beforeEach } from "@jest/globals";
import { loadMermaid, type MermaidInstance } from "../mermaidLoader";

const fakeMermaid = { initialize: () => {} } as unknown as MermaidInstance;
const scripts = () =>
  Array.from(document.head.querySelectorAll<HTMLScriptElement>("script"));

describe("loadMermaid", () => {
  beforeEach(() => {
    delete window.mermaid;
    document.head.innerHTML = "";
  });

  it("loads the app's own copy once for simultaneous callers", async () => {
    const first = loadMermaid();
    const second = loadMermaid();

    expect(scripts()).toHaveLength(1);
    expect(new URL(scripts()[0].src).origin).toBe(window.location.origin);

    window.mermaid = fakeMermaid;
    scripts()[0].onload?.(new Event("load"));

    expect(await first).toBe(fakeMermaid);
    expect(await second).toBe(fakeMermaid);
    expect(await loadMermaid()).toBe(fakeMermaid);
    expect(scripts()).toHaveLength(1);
  });

  it("tries again after a failed load", async () => {
    const failed = loadMermaid();
    scripts()[0].dispatchEvent(new Event("error"));
    await expect(failed).rejects.toThrow("could not be loaded");
    expect(scripts()).toHaveLength(0);

    const retried = loadMermaid();
    expect(scripts()).toHaveLength(1);
    window.mermaid = fakeMermaid;
    scripts()[0].onload?.(new Event("load"));
    expect(await retried).toBe(fakeMermaid);
  });

  it("fails when the file loads but is not Mermaid", async () => {
    const load = loadMermaid();
    scripts()[0].onload?.(new Event("load"));
    await expect(load).rejects.toThrow("could not be loaded");
  });
});
