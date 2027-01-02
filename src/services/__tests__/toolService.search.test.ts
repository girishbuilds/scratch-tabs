import { toolService } from "../toolService";

// The real tool list, without the stores and formats its actions import
jest.mock("../tabletActionService", () => ({ tabletActionService: {} }));

jest.mock("../../views/registry", () => ({
  smartViewRegistry: {
    getAllViews: () => [{ id: "json-workbench", label: "JSON Workbench", languageId: "json" }],
  },
}));
jest.mock("../../formats/registry", () => ({ formatRegistry: { getAll: () => [] } }));
jest.mock("../../db", () => ({ getRecentTools: jest.fn(), addRecentTool: jest.fn() }));

const findLabels = async (query: string) => {
  const { tablets, smartViews } = await toolService.search(query);
  return [...tablets, ...smartViews].map(({ label }) => label);
};

describe("searching the real tool list", () => {
  it.each([
    ["epoch", "Date & Time"],
    ["unix", "Date & Time"],
    ["color", "Colour Palette"],
    ["colour", "Colour Palette"],
    ["decode jwt", "JWT"],
    ["jwt decode", "JWT"],
    ["minify", "JSON Workbench"],
  ])("%s finds %s", async (query, label) => {
    expect(await findLabels(query)).toContain(label);
  });

  it("needs every word to match", async () => {
    expect(await findLabels("jwt zebra")).toEqual([]);
  });

  it("puts an exact name first", async () => {
    expect((await findLabels("jwt"))[0]).toBe("JWT");
  });
});
