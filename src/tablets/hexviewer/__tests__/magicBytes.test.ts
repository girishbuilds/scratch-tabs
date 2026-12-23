import { detectMagicBytes } from "../utils/magicBytes";

describe("detectMagicBytes", () => {
  const bytes = (...hex: number[]) => new Uint8Array(hex);

  it("returns null for empty input", () => {
    expect(detectMagicBytes(new Uint8Array(0))).toBeNull();
  });

  it("returns null for single byte", () => {
    expect(detectMagicBytes(bytes(0x89))).toBeNull();
  });

  it("returns null for unknown signature", () => {
    expect(detectMagicBytes(bytes(0xAA, 0xBB, 0xCC, 0xDD))).toBeNull();
  });

  it("detects PNG", () => {
    const result = detectMagicBytes(bytes(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A));
    expect(result).not.toBeNull();
    expect(result!.type).toBe("PNG Image");
    expect(result!.extension).toBe("png");
    expect(result!.mime).toBe("image/png");
  });

  it("detects JPEG", () => {
    const result = detectMagicBytes(bytes(0xFF, 0xD8, 0xFF, 0xE0));
    expect(result?.type).toBe("JPEG Image");
  });

  it("detects PDF", () => {
    const result = detectMagicBytes(bytes(0x25, 0x50, 0x44, 0x46, 0x2D));
    expect(result?.type).toBe("PDF Document");
    expect(result?.extension).toBe("pdf");
  });

  it("detects ZIP", () => {
    const result = detectMagicBytes(bytes(0x50, 0x4B, 0x03, 0x04, 0x14));
    expect(result?.type).toBe("ZIP Archive");
  });

  it("detects ELF", () => {
    const result = detectMagicBytes(bytes(0x7F, 0x45, 0x4C, 0x46, 0x02));
    expect(result?.type).toBe("ELF Executable/Library");
  });

  it("detects GZip", () => {
    const result = detectMagicBytes(bytes(0x1F, 0x8B, 0x08));
    expect(result?.type).toBe("GZip Archive");
  });

  it("detects SQLite", () => {
    const header = [0x53, 0x51, 0x4C, 0x69, 0x74, 0x65, 0x20, 0x66];
    const result = detectMagicBytes(new Uint8Array(header));
    expect(result?.type).toBe("SQLite Database");
  });

  it("detects PE executable", () => {
    const result = detectMagicBytes(bytes(0x4D, 0x5A, 0x90, 0x00));
    expect(result?.type).toBe("PE Executable (Windows)");
    expect(result?.extension).toBe("exe");
  });

  it("detects MP4 using offset-4 signature", () => {
    // 4 padding bytes, then 'ftyp'
    const result = detectMagicBytes(bytes(0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70));
    expect(result?.type).toBe("MP4 Video");
  });

  it("returns null if buffer is shorter than signature offset", () => {
    // MP4 needs at least 8 bytes
    const result = detectMagicBytes(bytes(0x00, 0x00, 0x00));
    expect(result).toBeNull();
  });
});

describe("formats that share a signature", () => {
  const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
  const box = (brand: string) => [0, 0, 0, 0x18, ...ascii("ftyp"), ...ascii(brand), 0, 0, 0, 0];
  const tar = [...new Array(257).fill(0x61), ...ascii("ustar"), 0, 0x30, 0x30];

  it.each([
    ["HEIC Image", box("heic")],
    ["HEIC Image", box("mif1")],
    ["AVIF Image", box("avif")],
    ["QuickTime Video", box("qt  ")],
    ["M4A Audio", box("M4A ")],
    ["MP4 Video", box("isom")],
    ["Mach-O Universal Binary", [0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2]],
    ["Java Class File", [0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 0x34]],
    ["TAR Archive", tar],
    ["WebAssembly Module", [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]],
    ["BMP Image", [0x42, 0x4d, 0x3a, 0, 0, 0, 0, 0, 0, 0, 0x36, 0, 0, 0]],
    ["TIFF Image", [0x49, 0x49, 0x2a, 0, 8, 0, 0, 0]],
    ["TIFF Image", [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8]],
    ["TrueType Font", [0, 1, 0, 0, 0, 0x0c, 0, 0x80]],
    ["OpenType Font", ascii("OTTO")],
    ["WOFF2 Font", ascii("wOF2")],
    ["WebP Image", [...ascii("RIFF"), 1, 0, 0, 0, ...ascii("WEBP")]],
    ["AVI Video", [...ascii("RIFF"), 1, 0, 0, 0, ...ascii("AVI ")]],
    ["Zstandard Archive", [0x28, 0xb5, 0x2f, 0xfd]],
    ["Text (UTF-16)", [0xff, 0xfe, 0x68, 0]],
    ["Text (UTF-16)", [0xfe, 0xff, 0, 0x68]],
  ])("%s", (type, bytes) => {
    expect(detectMagicBytes(Uint8Array.from(bytes))?.type).toBe(type);
  });

  it("does not take text starting with BM for an image", () => {
    expect(detectMagicBytes(Uint8Array.from(ascii("BMW is a car maker")))).toBeNull();
  });
});
