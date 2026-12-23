import "../pipelineOperations";
import "../../../services/pipeline/operations/coreOperations";
import "../../../services/pipeline/operations/dataFormats";
import "../../../services/pipeline/operations/extraction";
import "../../../services/pipeline/operations/web";
import "../../../services/pipeline/operations/xml";
import "../../../tablets/urlparser/pipelineOperations";
import { run, runSteps, type StepSpec } from "../../../services/pipeline/testUtils";

// Jest maps jsonpath-plus to a small stub, which has no filters or result paths
jest.mock("jsonpath-plus", () =>
  jest.requireActual("../../../../node_modules/jsonpath-plus/dist/index-node-cjs.cjs"),
);

const ID = "12345678901234567890";
const object = `{"id":${ID},"d":0.12345678901234567891,"n":{"x":[9007199254740993]}}`;
const compact = (text: string) => text.replace(/\s/g, "");

describe("operations keep the digits of large numbers", () => {
  it.each<[string, string, StepSpec, string]>([
    ["sort keys", `{"b":${ID},"a":1}`, ["json.sortKeys"], `{"a":1,"b":${ID}}`],
    ["flatten", object, ["json.flatten"], object.replace('"n":{"x":[9007199254740993]}', '"n.x":[9007199254740993]')],
    ["unflatten", `{"a.b":${ID}}`, ["json.unflatten"], `{"a":{"b":${ID}}}`],
    ["remove empty", `{"a":null,"b":${ID}}`, ["json.removeEmpty"], `{"b":${ID}}`],
    ["unstringify", JSON.stringify(object), ["json.unstringify"], object],
    ["unstringify a bare number", ID, ["json.unstringify"], ID],
    ["pick", object, ["json.pick", { paths: "n.x,id" }], `{"n":{"x":[9007199254740993]},"id":${ID}}`],
    ["merge", `{"a":${ID}}`, ["json.merge", { patch: '{"b":9007199254740993}' }], `{"a":${ID},"b":9007199254740993}`],
    ["extract JSON", `log ${object} end`, ["text.extract-json"], object],
    ["JSON to CSV", `[${object}]`, ["json.to-csv"], `id,d,n.x${ID},0.12345678901234567891,[9007199254740993]`],
    ["JSON to Markdown", `[{"id":${ID}}]`, ["json.to-markdown"], `|id||---||${ID}|`],
    ["JSON to XML", `{"id":${ID}}`, ["json.to-xml"], `<id>${ID}</id>`],
    ["JSON to YAML", object, ["json.to-yaml"], `id:${ID}d:0.12345678901234567891"n":x:-9007199254740993`],
    ["YAML to JSON", `id: ${ID}\nd: 0.12345678901234567891\nq: "${ID}"`, ["yaml.to-json"], `{"id":${ID},"d":0.12345678901234567891,"q":"${ID}"}`],
    ["YAML to JSON, as a key", `${ID}: 1`, ["yaml.to-json"], `{"${ID}":1}`],
    ["JSON to query string", `{"id":${ID},"l":[${ID}]}`, ["url.json-to-querystring"], `?id=${ID}&l=${ID}`],
    ["query string to JSON", `?id=${ID}`, ["url.querystring-to-json"], `{"id":${ID}}`],
    ["query string with a zero-padded number", `?id=00${ID}`, ["url.querystring-to-json"], `{"id":${Number(ID)}}`],
    ["template", "{{id}}/{{n}}", ["text.template", { data: object }], `${ID}/{"x":[9007199254740993]}`],
  ])("%s", async (_name, input, step, expected) => {
    expect(compact(await run(input, step))).toBe(expected);
  });

  // TOML integers stop at 64 bits, so larger ones have to be written as floats
  it.each([
    ["json.to-toml", `{"a":9007199254740993,"b":${ID},"c":0.12345678901234567891}`],
    ["yaml.to-toml", `a: 9007199254740993\nb: ${ID}\nc: 0.12345678901234567891`],
  ])("%s", async (id, input) => {
    expect((await run(input, [id])).trim()).toBe(`a = 9007199254740993\nb = ${ID}.0\nc = 0.12345678901234567891`);
  });

  it("signs a JWT with the exact claims", async () => {
    const token = await run(`{"sub":${ID}}`, ["jwt.sign", { secret: "k", addIat: false }]);
    expect(atob(token.split(".")[1])).toBe(`{"sub":${ID}}`);
  });
});

describe("JSONPath with large numbers", () => {
  // Both ids round to 9007199254740992
  const list = '[{"id":9007199254740993,"k/~":1},{"id":9007199254740992,"k/~":9007199254740995}]';

  it.each([
    ["$[*].id", "[9007199254740993,9007199254740992]"],
    ["$[?(@.id>5)]", list],
    ["$[1]['k/~']", "[9007199254740995]"],
    ["$", `[${list}]`],
    ["$[0].*~", '["id","k/~"]'],
  ])("%s", async (path, expected) => {
    expect(await run(list, ["json.jsonpath", { path, outputFormat: "compact" }])).toBe(expected);
  });

  it("writes exact values as lines", async () => {
    expect(await run(list, ["json.jsonpath", { path: "$[*].id", outputFormat: "lines" }])).toBe(
      "9007199254740993\n9007199254740992",
    );
  });

  it("warns when the filter itself compares a large number", async () => {
    const result = await runSteps(list, [["json.jsonpath", { path: "$[?(@.id==9007199254740993)]" }]]);
    expect(JSON.stringify(result)).toContain("too large to compare exactly");
  });
});
