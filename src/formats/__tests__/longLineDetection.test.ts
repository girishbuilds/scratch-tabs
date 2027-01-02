import {
  detectFormat,
  getPotentialFormatMatches,
  isAmbiguousFormat,
  sampleContentForDetection,
} from "../index";

const buildUsers = (targetLength: number) => {
  const users: object[] = [];
  let length = 0;
  while (length < targetLength) {
    const id = users.length;
    const user = { id, name: `User ${id}`, email: `user${id}@example.com`, tags: ["a", "b"] };
    length += JSON.stringify(user).length;
    users.push(user);
  }
  return users;
};

describe("format detection on very long lines", () => {
  it("detects 1 MB of one-line JSON without freezing", () => {
    const content = JSON.stringify(buildUsers(1_000_000));
    const startedAt = performance.now();

    expect(detectFormat(content)).toBe("json");
    expect(isAmbiguousFormat(content)).toBe(false);

    // This took minutes before long lines were limited. The bound is generous
    // so that a slow CI machine doesn't fail it.
    expect(performance.now() - startedAt).toBeLessThan(3000);
  });

  it("still recognises cut-off one-line JSON", () => {
    const content = JSON.stringify(buildUsers(200_000)).slice(0, -1);
    expect(detectFormat(content)).toBe("json");
  });

  it("still recognises a one-line OpenAPI document", () => {
    const paths = Object.fromEntries(
      Array.from({ length: 600 }, (_, i) => [
        `/items/${i}`,
        { get: { summary: `Get ${i}`, responses: { 200: { description: "OK" } } } },
      ]),
    );
    const content = JSON.stringify({ openapi: "3.0.0", info: { title: "API", version: "1" }, paths });
    expect(content.length).toBeGreaterThan(20_000);
    expect(detectFormat(content)).toBe("openapi");
  });

  it("offers only JSON-based formats for one-line JSON", () => {
    const content = JSON.stringify(buildUsers(30_000));
    const ids = getPotentialFormatMatches(content).map(({ id }) => id);
    expect(ids).toContain("json");
    expect(ids).not.toContain("python");
  });

  it("limits the sample by characters, at a line break when there is one", () => {
    expect(sampleContentForDetection("x".repeat(50_000))).toHaveLength(20_000);

    const lines = Array.from({ length: 50 }, () => "y".repeat(999)).join("\n");
    const sample = sampleContentForDetection(lines);
    expect(sample.length).toBeLessThanOrEqual(20_000);
    expect(sample.split("\n").every((line) => line.length === 999)).toBe(true);
  });
});
