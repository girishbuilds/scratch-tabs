/** Expected values come from RFC 8949 and the MessagePack and Protobuf documentation. */
import "../init";
import "../../../tablets/base64/pipelineOperations";
import { run } from "../testUtils";

const json = async (...args: Parameters<typeof run>) => JSON.parse(await run(...args));

describe("MessagePack to JSON", () => {
  it.each([
    ["82a7636f6d70616374c3a6736368656d6100", { compact: true, schema: 0 }],
    ["93ffd1ff00cb3ff8000000000000", [-1, -256, 1.5]],
    ["cfffffffffffffffff", "18446744073709551615"],
    ["c403ff00fe", "0xff00fe"],
    ["d6ff00000000", "1970-01-01T00:00:00.000Z"],
    ["8101a178", { "1": "x" }],
    ["ca3fc00000", 1.5],
    ["94ccffcdffffd080d1ff00", [255, 65535, -128, -256]],
    ["93d2ffffffffd3ffffffffffffffffc0", [-1, -1, null]],
    ["d9026869", "hi"],
    ["dc0002c2c3", [false, true]],
    ["de0001a16101", { a: 1 }],
    ["d7ff0000000400000000", "1970-01-01T00:00:00.000Z"],
    ["c70cff000f42400000000000000001", "1970-01-01T00:00:01.001Z"],
    ["d405ab", { extension: 5, data: "0xab" }],
    ["0102", [1, 2]],
  ])("decodes %s", async (hex, expected) => {
    expect(await json(hex, ["msgpack.to-json"])).toEqual(expected);
  });

  it.each(["93", "a568", "a1ff", "c1", "ddffffffff", "c702ff0000", "91".repeat(150)])("reports bad data %s", async (hex) => {
    await expect(run(hex, ["msgpack.to-json"])).rejects.toThrow(/Invalid MessagePack at byte/);
  });
});

describe("CBOR to JSON", () => {
  // RFC 8949, Appendix A
  it.each([
    ["1bffffffffffffffff", "18446744073709551615"],
    ["3bffffffffffffffff", "-18446744073709551616"],
    ["3903e7", -1000],
    ["f93e00", 1.5],
    ["f90001", 5.960464477539063e-8],
    ["f97c00", "Infinity"],
    ["fb3ff199999999999a", 1.1],
    ["c249010000000000000000", "18446744073709551616"],
    ["c11a514b67b0", "2013-03-21T20:04:00.000Z"],
    ["d82076687474703a2f2f7777772e6578616d706c652e636f6d", { tag: 32, value: "http://www.example.com" }],
    ["64f0908591", "𐅑"],
    ["826161a161626163", ["a", { b: "c" }]],
    ["5f42010243030405ff", "0x0102030405"],
    ["7f657374726561646d696e67ff", "streaming"],
    ["bf61610161629f0203ffff", { a: 1, b: [2, 3] }],
    ["a3f5f4f6f7f97e00f818", { true: false, null: null, NaN: "simple(24)" }],
    ["fa47c35000", 100000],
    ["f9fc00", "-Infinity"],
    ["c349010000000000000000", "-18446744073709551617"],
    ["d9d9f70102", [1, 2]],
    ["f0", "simple(16)"],
    ["9fff", []],
    ["a201020304", { "1": 2, "3": 4 }],
  ])("decodes %s", async (hex, expected) => {
    expect(await json(hex, ["cbor.to-json"])).toEqual(expected);
  });

  it.each(["82", "ff", "81ff", "a1ff", "1c", "1f", "3f", "fc", "5f41", "5f6161ff", "81".repeat(150)])("reports bad data %s", async (hex) => {
    await expect(run(hex, ["cbor.to-json"])).rejects.toThrow(/Invalid CBOR at byte/);
  });
});

describe("Protobuf to JSON", () => {
  // From the Protocol Buffers encoding guide
  it.each([
    ["089601", { "1": 150 }],
    ["120774657374696e67", { "2": "testing" }],
    ["1a03089601", { "3": { "1": 150 } }],
    ["220568656c6c6f280128022803", { "4": "hello", "5": [1, 2, 3] }],
    ["08feffffffffffffffff01", { "1": "18446744073709551614" }],
    ["0d0000c03f", { "1": { int: 1069547520, float: 1.5 } }],
    ["0a02ff00", { "1": "0xff00" }],
    ["0b10011c0c", null],
  ])("decodes %s", async (hex, expected) => {
    if (expected === null) {
      await expect(run(hex, ["protobuf.to-json"])).rejects.toThrow(/Invalid Protobuf at byte/);
    } else {
      expect(await json(hex, ["protobuf.to-json"])).toEqual(expected);
    }
  });

  it.each(["00", "0f", "0c", "0b1001", "08ffffffffffffffffffffff01", "0a05ff"])("reports bad data %s", async (hex) => {
    await expect(run(hex, ["protobuf.to-json"])).rejects.toThrow(/Invalid Protobuf at byte/);
  });

  it("reads 64-bit fields, empty fields and text that starts with a line break", async () => {
    expect(await json("09000000000000f83f", ["protobuf.to-json"])).toEqual({
      "1": { int: "4609434218613702656", float: 1.5 },
    });
    expect(await json("0a00", ["protobuf.to-json"])).toEqual({ "1": "" });
    expect(await json("0a040a686921", ["protobuf.to-json"])).toEqual({ "1": "\nhi!" });
  });

  it("reads groups", async () => {
    expect(await json("0b10010c", ["protobuf.to-json"])).toEqual({ "1": { "2": 1 } });
  });

  it("decodes bytes from an earlier step", async () => {
    const base64 = Buffer.from("120774657374696e67", "hex").toString("base64");
    expect(await json(base64, ["base64.decode"], ["protobuf.to-json"])).toEqual({ "2": "testing" });
  });
});

describe("Protobuf limits", () => {
  it("reads many repeated fields quickly", async () => {
    const start = performance.now();
    const values = await json("0801".repeat(50_000), ["protobuf.to-json", { indent: 0 }]);
    expect(values["1"]).toHaveLength(50_000);
    expect(performance.now() - start).toBeLessThan(2_000);
  }, 60_000);

  it("prefers a nested message to text that contains a tab", async () => {
    // { 1: { 4: "hello wor" } }, where the inner tag and length are a quote and a tab
    expect(await json("0a0b220968656c6c6f20776f72", ["protobuf.to-json"])).toEqual({ "1": { "4": "hello wor" } });
    const text = Buffer.from("name\tvalue\nnext line").toString("hex");
    expect(await json(`0a14${text}`, ["protobuf.to-json"])).toEqual({ "1": "name\tvalue\nnext line" });
  });
});
