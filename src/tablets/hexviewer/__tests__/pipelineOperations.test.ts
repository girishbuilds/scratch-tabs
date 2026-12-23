import "../pipelineOperations";
import "../../base64/pipelineOperations";
import { run } from "../../../services/pipeline/testUtils";

const json = async (...args: Parameters<typeof run>) => JSON.parse(await run(...args));

describe("Detect File Type", () => {
  it.each([
    ["89504E470D0A1A0A", "PNG Image"],
    ["1f 8b 08 00", "GZip Archive"],
    [Buffer.from("%PDF-1.7").toString("base64"), "PDF Document"],
  ])("detects %s", async (input, expected) => {
    expect((await run(input, ["binary.detect-type"])).split("\n")[0]).toBe(expected);
  });

  it("uses the bytes of the previous step", async () => {
    const png = Buffer.from("89504E470D0A1A0A", "hex").toString("base64");
    expect(await json(png, ["base64.decode"], ["binary.detect-type", { outputFormat: "json" }])).toMatchObject({
      mime: "image/png",
      size: 8,
    });
  });

  it("tells text from unknown data", async () => {
    expect(await run("hello", ["binary.detect-type", { inputFormat: "raw" }])).toContain("Text (UTF-8)");
    expect(await run("FF00FE80", ["binary.detect-type"])).toContain("Unknown");
  });

  it("asks for a format when the input is neither hex nor Base64", async () => {
    await expect(run("hello, world!", ["binary.detect-type"])).rejects.toThrow(/Choose an input format/);
  });
});

describe("Extract Strings from Binary", () => {
  const data = Buffer.concat([Buffer.from([0, 255]), Buffer.from("secret.dll"), Buffer.from([1]), Buffer.from("abc")]);

  it("lists printable runs of the minimum length", async () => {
    expect(await run(data.toString("hex"), ["binary.extract-strings"])).toBe("secret.dll");
    expect(await run(data.toString("hex"), ["binary.extract-strings", { minLength: 3 }])).toBe("secret.dll\nabc");
  });

  it("shows offsets", async () => {
    expect(await run(data.toString("hex"), ["binary.extract-strings", { showOffsets: true }])).toBe(
      "00000002  secret.dll",
    );
  });
});
