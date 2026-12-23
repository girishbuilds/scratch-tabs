import jsQR from "jsqr";
import "../pipelineOperations";
import { run } from "../../../services/pipeline/testUtils";

describe("Generate QR Code", () => {
  /** Draw block characters as pixels so a real QR reader can check them */
  const scan = (blocks: string, inkIsDark: boolean) => {
    const SCALE = 4;
    const rows = blocks.split("\n").flatMap((line) => [
      [...line].map((ch) => ch === "█" || ch === "▀"),
      [...line].map((ch) => ch === "█" || ch === "▄"),
    ]);
    const width = rows[0].length * SCALE;
    const height = rows.length * SCALE;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const ink = rows[Math.floor(y / SCALE)][Math.floor(x / SCALE)];
        pixels.fill(ink === inkIsDark ? 0 : 255, (y * width + x) * 4, (y * width + x) * 4 + 3);
        pixels[(y * width + x) * 4 + 3] = 255;
      }
    }
    return jsQR(pixels, width, height)?.data;
  };

  it.each([
    ["blocks-dark", false],
    ["blocks-light", true],
  ])("%s can be scanned", async (output, inkIsDark) => {
    expect(scan(await run("https://scratchtabs.com", ["qrcode.generate", { output }]), inkIsDark)).toBe(
      "https://scratchtabs.com",
    );
  });

  it("keeps Unicode text", async () => {
    expect(scan(await run("héllo 🚀", ["qrcode.generate"]), false)).toBe("héllo 🚀");
  });

  it("writes SVG", async () => {
    expect(await run("hi", ["qrcode.generate", { output: "svg" }])).toMatch(/^<svg [^>]+>.*<\/svg>$/);
  });

  it("explains when the input is too long", async () => {
    await expect(run("x".repeat(4000), ["qrcode.generate"])).rejects.toThrow(/too long for a QR code/);
  });
});
