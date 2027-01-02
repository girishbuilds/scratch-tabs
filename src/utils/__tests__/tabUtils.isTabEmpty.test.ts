import { countEmptyTabs, createTab, isTabEmpty } from "../tabUtils";

describe("isTabEmpty", () => {
  it("is true only for text tabs without text", () => {
    expect(isTabEmpty(createTab())).toBe(true);
    expect(isTabEmpty(createTab({ content: "  \n" }))).toBe(true);
    expect(isTabEmpty(createTab({ content: "text" }))).toBe(false);
  });

  it("doesn't count canvases, rich text tabs or tools, whose content is stored elsewhere", () => {
    const tabs = [
      createTab({ contentKind: "canvas" }),
      createTab({ isRich: true }),
      createTab({ isTablet: true }),
    ];
    expect(countEmptyTabs(tabs)).toBe(0);
  });
});
