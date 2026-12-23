import "../../init";
import "../../../../tablets/base64/pipelineOperations";
import { run } from "../../testUtils";

const DUMP_HEX = "000102030405060708090a0b0c0d0e0f10111213000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000656e64".toUpperCase();
// hexdump -C, which writes "*" for repeated rows
const HEXDUMP = `00000000  00 01 02 03 04 05 06 07  08 09 0a 0b 0c 0d 0e 0f  |................|
00000010  10 11 12 13 00 00 00 00  00 00 00 00 00 00 00 00  |................|
00000020  00 00 00 00 00 00 00 00  00 00 00 00 00 00 00 00  |................|
*
00000040  00 00 00 00 65 6e 64                              |....end|
00000047`;
const XXD = `00000000: 0001 0203 0405 0607 0809 0a0b 0c0d 0e0f  ................
00000010: 1011 1213 0000 0000 0000 0000 0000 0000  ................
00000020: 0000 0000 0000 0000 0000 0000 0000 0000  ................
00000030: 0000 0000 0000 0000 0000 0000 0000 0000  ................
00000040: 0000 0000 656e 64                        ....end`;

describe("UTF-16", () => {
  const command = "Write-Host 'héllo 🚀'";
  const encoded = Buffer.from(command, "utf16le").toString("base64");

  it("decodes a PowerShell encoded command", async () => {
    expect(await run(encoded, ["base64.decode"], ["encoding.utf16-decode"])).toBe(command);
  });

  it("builds a PowerShell encoded command", async () => {
    expect(await run(command, ["encoding.utf16-encode"], ["base64.encode"])).toBe(encoded);
  });

  it.each([
    ["le", true],
    ["le", false],
    ["be", true],
    ["be", false],
  ])("detects byte order %s (mark: %p)", async (endian, bom) => {
    expect(await run("hello", ["encoding.utf16-encode", { endian, bom }], ["encoding.utf16-decode"])).toBe("hello");
  });

  it("rejects an odd number of bytes", async () => {
    await expect(run("abc", ["encoding.utf16-decode"])).rejects.toThrow(/even number/);
  });
});

describe("Hex dump", () => {
  it("matches hexdump -C", async () => {
    const expected = HEXDUMP.split("\n").slice(0, 2).join("\n");
    expect(await run(DUMP_HEX.slice(0, 64), ["encoding.from-hex"], ["encoding.to-hexdump"])).toBe(expected);
    const last = await run(DUMP_HEX.slice(-14), ["encoding.from-hex"], ["encoding.to-hexdump"]);
    expect(last.slice(8)).toBe(HEXDUMP.split("\n")[4].slice(8));
  });

  it.each([
    ["hexdump -C", HEXDUMP],
    ["xxd", XXD],
  ])("reads %s output", async (_name, dump) => {
    expect(await run(dump, ["encoding.from-hexdump"], ["encoding.to-hex"])).toBe(DUMP_HEX);
  });

  it("reads its own output, including | and > in the text column", async () => {
    const text = "a|b > c  deadbeef\n".repeat(5);
    expect(await run(text, ["encoding.to-hexdump"], ["encoding.from-hexdump"])).toBe(text);
  });

  it.each([
    ["*\n00000010  41", /unexpected offset/],
    ["00000000  4g", /invalid hex/],
  ])("rejects the damaged dump %j", async (dump, message) => {
    await expect(run(dump, ["encoding.from-hexdump"])).rejects.toThrow(message);
  });

  it("rejects other text", async () => {
    await expect(run("hello world", ["encoding.from-hexdump"])).rejects.toThrow(/Line 1/);
  });
});

describe("Bits and bytes", () => {
  it.each([
    ["rol", 1, "8101", "0302"],
    ["ror", 1, "8101", "C080"],
    ["shl", 4, "8101", "1010"],
    ["shr", 4, "8101", "0800"],
    ["rol", 0, "8101", "8101"],
  ])("%s by %d", async (operation, amount, input, expected) => {
    expect(
      await run(input, ["encoding.from-hex"], ["logic.bit-shift", { operation, amount }], ["encoding.to-hex"]),
    ).toBe(expected);
  });

  it("rejects a shift outside 0 to 7", async () => {
    await expect(run("a", ["logic.bit-shift", { amount: 8 }])).rejects.toThrow(/0 to 7/);
  });

  it.each([
    ["2", "0201040306050807"],
    ["4", "0403020108070605"],
    ["8", "0807060504030201"],
    ["all", "0807060504030201"],
  ])("swaps %s byte words", async (wordSize, expected) => {
    expect(
      await run("0102030405060708", ["encoding.from-hex"], ["logic.swap-bytes", { wordSize }], ["encoding.to-hex"]),
    ).toBe(expected);
  });

  it("rejects input that does not fill the last word", async () => {
    await expect(run("abc", ["logic.swap-bytes"])).rejects.toThrow(/multiple of 4/);
  });
});

describe("Classical ciphers", () => {
  it("Caesar encrypts, decrypts and lists every shift", async () => {
    expect(await run("Xyz, abc!", ["encryption.caesar"])).toBe("Abc, def!");
    expect(await run("Abc, def!", ["encryption.caesar", { mode: "decrypt" }])).toBe("Xyz, abc!");
    const all = (await run("Khoor", ["encryption.caesar", { mode: "all" }])).split("\n");
    expect(all).toHaveLength(25);
    expect(all[2]).toBe(" 3: Hello");
  });

  it("Vigenère matches the textbook example and skips punctuation", async () => {
    const key = "LEMON";
    expect(await run("ATTACKATDAWN", ["encryption.vigenere", { key }])).toBe("LXFOPVEFRNHR");
    expect(await run("Lxfopv, ef rnhr!", ["encryption.vigenere", { key, mode: "decrypt" }])).toBe("Attack, at dawn!");
    await expect(run("x", ["encryption.vigenere", { key: "123" }])).rejects.toThrow(/letters/);
  });
});

describe("From Hex Dump with other tools' output", () => {
  const TEXT = "hello world, this is odd";

  // Output of macOS hexdump, od -x, and Linux od -x for the same file
  it.each([
    ["hexdump", "0000000 6568 6c6c 206f 6f77 6c72 2c64 7420 6968\n0000010 2073 7369 6f20 6464                    \n0000018"],
    ["od -x", "0000000      6568    6c6c    206f    6f77    6c72    2c64    7420    6968\n0000020      2073    7369    6f20    6464\n0000030"],
  ])("reads %s, which swaps each pair of bytes", async (_name, dump) => {
    expect(await run(dump, ["encoding.from-hexdump"])).toBe(TEXT);
  });

  it("drops the padding of an odd length", async () => {
    expect(await run("0000000 6568 6c6c 006f\n0000005", ["encoding.from-hexdump"])).toBe("hello");
  });

  it.each([
    ["od", "0000000    062550  066154  000157\n0000005"],
    ["xxd -b", "00000000: 01101000 01100101 01101100 01101100 01101111           hello"],
    ["xxd -b", "00000000: 01101000 01100101 01101100 01101100 01101111 00100000  hello \n00000006: 01110111  w"],
    ["xxd -e", "00000000: 6c6c6568       6f                    hello"],
    ["xxd -e", "00000000: 6c6c6568 6f77206f 2c646c72 69687420  hello world, thi"],
    ["xxd -p", "68656c6c6f"],
    ["a dump with missing rows", "00000000  61 62  |ab|\n00000040  63  |c|"],
  ])("rejects %s with an explanation", async (_name, dump) => {
    await expect(run(dump, ["encoding.from-hexdump"])).rejects.toThrow(/hexdump -C|From Hex|offset/);
  });

  it("accepts part of a dump that does not start at zero", async () => {
    expect(await run("00000010  61 62  |ab|", ["encoding.from-hexdump"])).toBe("ab");
  });
});
