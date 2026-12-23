import { renderHook } from "@testing-library/react";
import {
  extractJsonFromContent, flattenJson, removeEmptyValues, sortJsonKeys, unflattenJson, unstringifyJsonContent,
} from "../actions/jsonOperations";
import { transformToSnakeCase } from "../actions/jsonTransformations";
import { formatFixedJson, formatSanitizedJson, sanitizeJson } from "../actions/jsonAutoFix";
import { useJsonOperations } from "../hooks/useJsonOperations";
import { useJsonTransformations } from "../hooks/useJsonTransformations";
import { useQueryResult } from "../hooks/useQueryResult";
import { jsonMergeStrategy } from "../mergeStrategy";
import { jsonShareStrategy } from "../shareStrategy";
import { registerJsonValidationProvider } from "../validation";
import { convertToCsv } from "../utils/generateCsv";
import { generateDocumentationJson } from "../utils/documentationGenerator";
import { convertToXml } from "../utils/generateXml";
import { convertToYaml } from "../utils/generateYaml";
import { extractData } from "../utils/jsonQuery";
import { parseExact, stringifyExact } from "../../../services/pipeline/exactJson";

const ID = "12345678901234567890";
const json = `{"myId":${ID}}`;
const compact = (text?: string) => text?.replace(/\s/g, "");

describe("Smart View actions keep the digits of large numbers", () => {
  it.each<[string, () => string | undefined, string]>([
    ["sort keys", () => sortJsonKeys(json), json],
    ["flatten", () => flattenJson(`{"a":${json}}`), `{"a.myId":${ID}}`],
    ["unflatten", () => unflattenJson(`{"a.myId":${ID}}`), `{"a":${json}}`],
    ["remove empty", () => removeEmptyValues(json), json],
    ["unstringify", () => unstringifyJsonContent(JSON.stringify(json)), json],
    ["extract", () => extractJsonFromContent(`x ${json} y`)[0], json],
    ["key case", () => transformToSnakeCase(json), `{"my_id":${ID}}`],
    ["auto-fix", () => formatFixedJson(json), json],
    ["sanitize", () => sanitizeJson(`{"myId":${ID},"s":"\u0001"}`).sanitizedContent, `{"myId":${ID},"s":"\\u0001"}`],
    ["format sanitized", () => formatSanitizedJson(json), json],
    ["CSV", () => convertToCsv(`[{"id":${ID},"l":[${ID}]}]`, { arrayExpansion: "stringify" }).csv, `id,l${ID},[${ID}]`],
    ["YAML", () => convertToYaml(parseExact(json)), `myId:${ID}`],
    ["trim for sharing", () => jsonShareStrategy.applyTrim(json, ["myId"]), json],
  ])("%s", (_name, action, expected) => {
    expect(compact(action())).toBe(expected);
  });

  it("XML", () => {
    expect(convertToXml(parseExact(json))).toContain(`<myId>${ID}</myId>`);
  });

  it("Format Document", () => {
    let provider: { provideDocumentFormattingEdits: (model: unknown) => { text: string }[] } | undefined;
    registerJsonValidationProvider({
      languages: { registerDocumentFormattingEditProvider: (_: string, p: typeof provider) => (provider = p) },
      editor: { setModelMarkers: () => {} },
    });
    const edits = provider!.provideDocumentFormattingEdits({ getValue: () => json, getFullModelRange: () => ({}) });
    expect(compact(edits[0].text)).toBe(json);
  });

  it("merging tabs", () => {
    const tab = (id: string, content: string) => ({ id, title: id, language: "json", content });
    const merge = (a: string, b: string) =>
      jsonMergeStrategy.merge([tab("a", a), tab("b", b)] as never, { conflictPolicy: "stop" } as never);
    expect(merge(json, '{"b":1}')).toMatchObject({ ok: true, content: `{\n  "myId": ${ID},\n  "b": 1\n}` });
    // These round to the same number, but they are different values
    expect(merge('{"id":9007199254740993}', '{"id":9007199254740992}')).toMatchObject({ ok: false });
  });

  it("query results", () => {
    const { result } = renderHook(() => useQueryResult(json, "myId"));
    expect(result.current.text).toBe(ID);
  });

  it("documentation export, masking large numbers as numbers", () => {
    const value = parseExact(`{"a":${ID},"b":${ID},"c":${ID}}`);
    const result = generateDocumentationJson(value, { b: "mask-value", c: "mask-type" });
    expect(stringifyExact(result)).toBe(`{"a":${ID},"b":0,"c":"<number>"}`);
  });

  it("extracting values, including by a large number", () => {
    const rows = '{"r":[{"id":9007199254740993},{"id":9007199254740992}]}';
    const extract = (condition?: string) =>
      stringifyExact(extractData(rows, { arrayPath: "r", propertyToExtract: "id", condition }).results);
    expect(extract()).toBe("[9007199254740993,9007199254740992]");
    expect(extract("id == 9007199254740993")).toBe("[9007199254740993]");
    expect(extract("id != 9007199254740993")).toBe("[9007199254740992]");
    expect(extract("id > 5")).toBe("[9007199254740993,9007199254740992]");
  });

  it("the options menu", () => {
    let text = "";
    const editor = {
      getValue: () => json,
      setValue: (value: string) => (text = value),
      getModel: () => ({ getFullModelRange: () => ({}) }),
      executeEdits: (_: string, edits: { text: string }[]) => (text = edits[0].text),
    } as never;
    const { result } = renderHook(() => ({ ...useJsonOperations(editor, () => {}), ...useJsonTransformations(editor) }));
    const { handleSortKeys, handleFlatten, handleUnflatten, handleRemoveEmpty, handleExtractJson, handleToCamelCase } = result.current;
    for (const action of [handleSortKeys, handleFlatten, handleUnflatten, handleRemoveEmpty, handleExtractJson, handleToCamelCase]) {
      text = "";
      action();
      expect(compact(text)).toBe(json);
    }
  });
});
