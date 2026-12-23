import { base64Formats, getFormatById } from "../utils/base64Formats";

describe("Base64 formats", () => {
  // "hi?>" is aGk/Pg== and ">>>" is Pj4+, which cover "/", "+" and padding
  it.each([
    ["standard", "aGk/Pg==", "Pj4+"],
    ["url-safe", "aGk_Pg", "Pj4-"],
    ["mime", "aGk/Pg==", "Pj4+"],
    ["utf7", "+aGk,Pg-", "+Pj4+--"],
    ["imap-utf7", "&aGk,Pg-", "&Pj4&--"],
  ])("%s encodes and decodes", (id, slashAndPadding, plus) => {
    const format = getFormatById(id);
    expect(format.encode("hi?>")).toBe(slashAndPadding);
    expect(format.encode(">>>")).toBe(plus);
    expect(format.decode(slashAndPadding)).toBe("hi?>");
    expect(format.decode(plus)).toBe(">>>");
  });

  it.each(base64Formats.map((format) => format.id))("%s keeps Unicode text and validates itself", (id) => {
    const format = getFormatById(id);
    const encoded = format.encode("héllo 🚀 世界");
    expect(format.decode(encoded)).toBe("héllo 🚀 世界");
    expect(format.validate(encoded)).toBe(true);
    expect(format.validate("not base64!")).toBe(false);
  });

  it("ignores line breaks in MIME", () => {
    expect(getFormatById("mime").decode("aGk/\r\nPg==")).toBe("hi?>");
  });

  it("rejects bad input and unknown formats", () => {
    expect(() => getFormatById("utf7").decode("x")).toThrow("Invalid UTF-7 format");
    expect(() => getFormatById("imap-utf7").decode("x")).toThrow("Invalid IMAP UTF-7 format");
    expect(() => getFormatById("nope")).toThrow("Unknown Base64 format");
  });
});
