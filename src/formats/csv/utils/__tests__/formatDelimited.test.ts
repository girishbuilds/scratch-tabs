import { detectDelimiter, formatDelimited } from "../formatDelimited";

describe("formatDelimited", () => {
  it("keeps quoted values exactly as they are", () => {
    const content = 'id,name,note\n1,"Smith, John","said ""hi, there"""\n2,Ada,"  padded  "';
    expect(formatDelimited(content)).toBe(content);
  });

  it("trims the spacing around unquoted values", () => {
    expect(formatDelimited("id , name\n1 ,  Ada  ")).toBe("id,name\n1,Ada");
  });

  it("removes spacing outside the quotes only", () => {
    expect(formatDelimited('a, b\n1,  " x, y "  ')).toBe('a,b\n1," x, y "');
  });

  it("keeps line breaks inside quotes", () => {
    const content = 'id,note\n1,"first,  line\n  second line"\n2,ok';
    expect(formatDelimited(content)).toBe(content);
  });

  it("keeps empty fields, blank lines and the final line break", () => {
    expect(formatDelimited("a,b,c\n1,,\n\n2,,3\n")).toBe("a,b,c\n1,,\n\n2,,3\n");
  });

  it("leaves content with an unclosed quote alone", () => {
    const content = 'a,b\n1, "oops\n2, 3';
    expect(formatDelimited(content)).toBe(content);
  });

  it.each([
    ["a,b", ","],
    ["a\tb", "\t"],
    ["a;b", ";"],
    ["a|b", "|"],
    ['"a,b,c";d', ";"],
    ["single", null],
  ])("finds the delimiter of %j", (header, expected) => {
    expect(detectDelimiter(header)).toBe(expected);
  });
});
