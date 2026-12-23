import {
  base64ToBytes,
  bytesToHex,
  bytesToLatin1,
  bytesToOutput,
  decodeUtf8,
  hexToBytes,
  inputToBytes,
  latin1ToBytes,
  rawInputToBytes,
  readBinaryInput,
} from "../bytes";

const BYTES = Uint8Array.from([0xff, 0x00, 0xfe]);

describe("pipeline bytes", () => {
  it("converts Latin-1 both ways, including input longer than one chunk", () => {
    const long = new Uint8Array(100_000).map((_, i) => i);
    expect(latin1ToBytes(bytesToLatin1(long))).toEqual(long);
    expect(latin1ToBytes("世")).toBeNull();
  });

  it("keeps a byte order mark and refuses invalid UTF-8", () => {
    expect(decodeUtf8(Uint8Array.from([0xef, 0xbb, 0xbf, 0x41]))).toBe("\uFEFFA");
    expect(decodeUtf8(BYTES)).toBeNull();
  });

  it("reads hex with any separator, and rejects bad hex", () => {
    for (const hex of ["ff00fe", "FF 00 FE", "ff:00:fe", "0xff, 0x00, 0xfe", "ff-00-fe"]) {
      expect(hexToBytes(hex)).toEqual(BYTES);
    }
    expect(() => hexToBytes("fg")).toThrow(/0-9 and A-F/);
    expect(() => hexToBytes("fff")).toThrow(/odd number/);
  });

  it("reads Base64 with or without padding, and URL-safe", () => {
    expect(bytesToHex(base64ToBytes("/wD+gA=="))).toBe("ff00fe80");
    expect(bytesToHex(base64ToBytes("_wD-gA"))).toBe("ff00fe80");
    expect(() => base64ToBytes("a!")).toThrow("Invalid Base64 input");
  });

  it("prefers the bytes of the previous step over the text", () => {
    const context = { inputBytes: BYTES };
    expect(inputToBytes("ignored", context)).toBe(BYTES);
    expect(rawInputToBytes("ignored", context)).toBe(BYTES);
    expect(readBinaryInput("ignored", "auto", context)).toBe(BYTES);
    expect(readBinaryInput("ignored", "raw", context)).toBe(BYTES);
  });

  it("reads a chosen format, or detects it", () => {
    expect(readBinaryInput("ff00fe", "hex")).toEqual(BYTES);
    expect(readBinaryInput("/wD+", "base64")).toEqual(BYTES);
    expect(readBinaryInput("ff00fe", "auto")).toEqual(BYTES);
    expect(readBinaryInput("/wD+", "auto")).toEqual(BYTES);
    expect(() => readBinaryInput("hello, world", "auto")).toThrow(/Choose an input format/);
  });

  it("reports the exact bytes behind its output", () => {
    const setOutputBytes = jest.fn();
    expect(bytesToOutput(BYTES, { setOutputBytes })).toBe("\u00ff\u0000\u00fe");
    expect(setOutputBytes).toHaveBeenCalledWith(BYTES);
  });
});
