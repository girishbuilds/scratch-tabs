import "../pipelineOperations";
import { run, runSteps } from "../../../services/pipeline/testUtils";
import { validateSchema } from "../utils/schema";

const json = async (...args: Parameters<typeof run>) => JSON.parse(await run(...args));

describe("Format and Minify JSON", () => {
  const big = '{"id":12345678901234567890}';

  it("keeps large numbers when formatting", async () => {
    expect(await run(big, ["json.format", { indent: 4 }])).toBe('{\n    "id": 12345678901234567890\n}');
  });

  it("keeps large numbers when minifying", async () => {
    expect(await run('{ "id": 12345678901234567890 }', ["json.minify"])).toBe(big);
  });

  it.each(["json.format", "json.minify"])("%s still rejects invalid JSON", async (id) => {
    await expect(run('{"id":}', [id])).rejects.toThrow();
  });
});

describe("JMESPath Query", () => {
  const input = JSON.stringify({ users: [{ name: "Ada", age: 36 }, { name: "Bob", age: 20 }] });

  it("filters and reshapes", async () => {
    expect(await json(input, ["json.jmespath", { query: "users[?age > `30`].{n: name}" }])).toEqual([{ n: "Ada" }]);
  });

  it("returns null when nothing matches", async () => {
    expect(await run(input, ["json.jmespath", { query: "nothing.here" }])).toBe("null");
  });

  it.each(["users[", "users..name", ""])("reports the bad expression %p", async (query) => {
    await expect(run(input, ["json.jmespath", { query }])).rejects.toThrow(/JMESPath expression/);
  });
});

describe("Generate JSON Schema", () => {
  it("merges array items", async () => {
    const input = '[{"id":1,"tag":null},{"id":2.5,"tag":"x","extra":[]}]';
    expect(await json(input, ["json.generate-schema"])).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "number" }, tag: { type: ["null", "string"] }, extra: { type: "array" } },
        required: ["id", "tag"],
      },
    });
  });

  it("produces a schema its own sample passes", async () => {
    const input = '{"a":[1,"x",null,{"b":[[]]}],"c":true}';
    const schema = await run(input, ["json.generate-schema"]);
    expect(await run(input, ["json.validate-schema", { schema }])).toBe("Valid");
  });
});

describe("Validate JSON Schema", () => {
  const validate = (value: unknown, schema: unknown, output = "summary") =>
    run(JSON.stringify(value), ["json.validate-schema", { schema: JSON.stringify(schema), output }]);

  it.each([
    [3, { type: "integer" }, true],
    [3.5, { type: "integer" }, false],
    [3, { type: "number" }, true],
    ["x", { enum: ["y"] }, false],
    [{ a: 1, b: 2 }, { const: { b: 2, a: 1 } }, true],
    [{ a: 1 }, { properties: { a: {} }, additionalProperties: false }, true],
    [{ b: 1 }, { properties: { a: {} }, additionalProperties: false }, false],
    [{ x_1: "s" }, { patternProperties: { "^x_": { type: "number" } } }, false],
    [[1, "a"], { prefixItems: [{ type: "number" }], items: { type: "string" } }, true],
    [[1, 1], { uniqueItems: true }, false],
    [5, { anyOf: [{ type: "string" }, { minimum: 5 }] }, true],
    [5, { oneOf: [{ type: "number" }, { minimum: 5 }] }, false],
    [5, { not: { type: "number" } }, false],
    [0.3, { multipleOf: 0.1 }, true],
    ["🚀", { maxLength: 1 }, true],
    ["ab", { pattern: "^a$" }, false],
    ["nope", { format: "email" }, false],
    [{ child: { child: 1 } }, { $defs: { n: { type: "object", properties: { child: { $ref: "#/$defs/n" } } } }, $ref: "#/$defs/n" }, false],
    [{ kind: "b" }, { if: { properties: { kind: { const: "a" } } }, then: true, else: { maxProperties: 0 } }, false],
    [[1], { items: [{ type: "string" }] }, false],
    [["a", "b"], { items: [{ type: "string" }], additionalItems: false }, false],
    [[1, 2], { contains: { const: 3 } }, false],
    [[], { minItems: 1 }, false],
    [{ ab: 1 }, { propertyNames: { maxLength: 1 } }, false],
    [1, { allOf: [{ minimum: 0 }, { exclusiveMaximum: 1 }] }, false],
    [1, { exclusiveMinimum: 1 }, false],
    [1, false, false],
    [{ kind: "a" }, { if: { properties: { kind: { const: "a" } } }, then: { required: ["size"] } }, false],
  ])("%j against %j is valid: %p", async (value, schema, valid) => {
    expect(JSON.parse(await validate(value, schema, "json")).valid).toBe(valid);
  });

  it("lists every problem with its path", async () => {
    const schema = { required: ["id"], properties: { tags: { items: { type: "string" } } } };
    expect(await validate({ tags: ["a", 1] }, schema)).toBe(
      'Invalid (2 errors)\n$ is missing required property "id"\n$.tags[1] must be string, not integer',
    );
  });

  it.each([
    ["not json", /schema is not valid JSON/],
    ['{"$ref":"#/$defs/missing"}', /was not found/],
    ['{"$ref":"https://a.test/s.json"}', /Only local references/],
    ['{"$ref":"#"}', /refers to itself/],
    ["3", /must be an object/],
  ])("explains the bad schema %s", async (schema, message) => {
    await expect(run("1", ["json.validate-schema", { schema }])).rejects.toThrow(message);
  });

  it("rejects input that is not JSON", async () => {
    await expect(run("{", ["json.validate-schema", { schema: "{}" }])).rejects.toThrow(/Invalid JSON/);
  });

  it("warns about keywords it does not check", async () => {
    const schema = JSON.stringify({ unevaluatedProperties: false });
    const result = await runSteps("{}", [["json.validate-schema", { schema }]]);
    expect(result.stepResults[0].warning).toContain("unevaluatedProperties");
  });

  it("can stop the pipeline when the JSON does not match", async () => {
    await expect(validate(1, { type: "string" }, "input")).rejects.toThrow(/does not match the schema/);
  });
});

describe("large numbers", () => {
  it("JMESPath returns them unchanged", async () => {
    const doc = '\uFEFF{"rows":[{"id":9007199254740993,"n":1},{"id":7,"n":2}]}';
    expect(await run(doc, ["json.jmespath", { query: "rows[?id > `10`].id | [0]" }])).toBe("9007199254740993");
  });

  it("JMESPath warns when two of them cannot be told apart", async () => {
    const doc = "[9007199254740992, 9007199254740993]";
    const result = await runSteps(doc, [["json.jmespath", { query: "[1]" }]]);
    expect(result.stepResults[0].warning).toMatch(/too large/);
  });

  it("schema validation warns that they were rounded", async () => {
    const schema = '{"const":9007199254740992}';
    const result = await runSteps("9007199254740993", [["json.validate-schema", { schema }]]);
    expect(result.stepResults[0].warning).toMatch(/too large/);
  });
});

describe("schema checks that used to pass bad values", () => {
  const validate = (value: unknown, schema: unknown) =>
    validateSchema(value, schema as Parameters<typeof validateSchema>[1]).valid;

  it.each([
    ["date", "2024-02-29", true],
    ["date", "2024-02-30", false],
    ["date", "2023-02-29", false],
    ["date-time", "2024-02-29T23:59:60Z", true],
    ["date-time", "2024-02-29T12:00:00.5+05:30", true],
    ["date-time", "2024-13-45T99:99:99Z", false],
    ["date-time", "2024-02-30T10:00:00Z", false],
    ["ipv4", "192.0.2.1", true],
    ["ipv4", "1.2.3.4.", false],
    ["ipv4", "01.2.3.4", false],
    ["ipv4", "256.1.1.1", false],
  ])("%s %s is %p", (format, value, expected) => {
    expect(validate(value, { format })).toBe(expected);
  });

  it("reads draft-04 exclusive limits", () => {
    expect(validate(3, { minimum: 3, exclusiveMinimum: true })).toBe(false);
    expect(validate(3, { minimum: 3, exclusiveMinimum: false })).toBe(true);
    expect(validate(3, { maximum: 3, exclusiveMaximum: true })).toBe(false);
  });

  it("follows $anchor references", () => {
    const schema = { $ref: "#foo", $defs: { A: { $anchor: "foo", type: "integer" } } };
    expect(validate(1, schema)).toBe(true);
    expect(validate("x", schema)).toBe(false);
    expect(() => validate(1, { $ref: "#bar" })).toThrow(/not found/);
  });

  it("counts contains matches", () => {
    expect(validate([1], { contains: { minimum: 5 }, minContains: 0 })).toBe(true);
    expect(validate([5, 6], { contains: { minimum: 5 }, minContains: 3 })).toBe(false);
    expect(validate([5, 6], { contains: { minimum: 5 }, maxContains: 1 })).toBe(false);
  });

  it("reports a very large number of errors", () => {
    const { errors } = validateSchema({ a: Array(200_000).fill(1) }, { properties: { a: { items: { type: "string" } } } });
    expect(errors).toHaveLength(200_000);
  });
});
