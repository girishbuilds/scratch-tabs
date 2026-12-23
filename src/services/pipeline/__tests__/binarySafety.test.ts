/**
 * Binary safety of the pipeline.
 *
 * Every test runs a real pipeline through the executor, because the bugs
 * covered here only appear when bytes travel from one step to the next.
 * Expected values come from Node's crypto/zlib rather than from app code.
 */
import * as nodeCrypto from "crypto";
import * as zlib from "zlib";
import {
  CompressionStream as NodeCompressionStream,
  DecompressionStream as NodeDecompressionStream,
} from "stream/web";
import "../init";
import "../../../tablets/base64/pipelineOperations";
import "../../../tablets/checksum/pipelineOperations";
import { executeSingleOperation } from "../pipelineExecutor";
import { run, runSteps, type StepSpec } from "../testUtils";

const g = globalThis as Record<string, unknown>;
const saved: Record<string, unknown> = {};

beforeAll(() => {
  // jsdom has no compression streams; use the ones built into Node.
  const polyfills: Record<string, unknown> = {
    CompressionStream: NodeCompressionStream,
    DecompressionStream: NodeDecompressionStream,
    Response: class {
      constructor(private stream: AsyncIterable<Uint8Array>) {}
      async arrayBuffer() {
        const chunks: Uint8Array[] = [];
        for await (const chunk of this.stream) chunks.push(chunk);
        return Uint8Array.from(Buffer.concat(chunks)).buffer;
      }
    },
  };
  for (const [name, value] of Object.entries(polyfills)) {
    saved[name] = g[name];
    g[name] = value;
  }
});

afterAll(() => {
  Object.assign(g, saved);
});

const UNICODE = "héllo 🚀 世界";
// Not valid UTF-8, so it can only survive as bytes.
const BINARY_HEX = "FF00FE80";
const BINARY = Buffer.from(BINARY_HEX, "hex");
const ALL_BYTES = Buffer.from(Array.from({ length: 256 }, (_, i) => i));

describe("fix 1: Gzip and Gunzip keep non-ASCII text", () => {
  it("round-trips Unicode text", async () => {
    expect(await run(UNICODE, ["compression.gzip"], ["compression.gunzip"])).toBe(UNICODE);
  });

  it("reads Unicode text compressed by another tool", async () => {
    const compressed = zlib.gzipSync(Buffer.from(UNICODE)).toString("base64");
    expect(await run(compressed, ["compression.gunzip"])).toBe(UNICODE);
  });

  it.each([
    ["compression.gunzip", zlib.gzipSync],
    ["compression.unzlib", zlib.deflateSync],
    ["compression.inflate", zlib.deflateRawSync],
  ] as const)("%s passes binary content to the next step", async (id, compress) => {
    const compressed = compress(ALL_BYTES).toString("base64");
    expect(await run(compressed, [id], ["encoding.to-hex"])).toBe(ALL_BYTES.toString("hex").toUpperCase());
  });
});

describe("fix 2: Base64 Latin-1 option", () => {
  it("encodes text as Latin-1", async () => {
    expect(await run("café", ["base64.encode", { encoding: "latin1" }])).toBe(
      Buffer.from("café", "latin1").toString("base64"),
    );
  });

  it("decodes Latin-1 text", async () => {
    const encoded = Buffer.from("café", "latin1").toString("base64");
    expect(await run(encoded, ["base64.decode", { encoding: "latin1" }])).toBe("café");
  });

  it("encodes and decodes with the ASCII option", async () => {
    expect(await run("hello", ["base64.encode", { encoding: "ascii" }])).toBe("aGVsbG8=");
    expect(await run("aGVsbG8=", ["base64.decode", { encoding: "ascii" }])).toBe("hello");
  });

  it("rejects characters the chosen encoding cannot represent", async () => {
    await expect(run("🚀", ["base64.encode", { encoding: "latin1" }])).rejects.toThrow(/Latin-1/);
    await expect(run("é", ["base64.encode", { encoding: "ascii" }])).rejects.toThrow(/ASCII/);
  });
});

describe("fix 3: Base64 Decode accepts binary data", () => {
  it("passes the exact bytes to the next step", async () => {
    expect(await run(BINARY.toString("base64"), ["base64.decode"], ["encoding.to-hex"])).toBe(BINARY_HEX);
  });

  it("does the same for Base64URL", async () => {
    expect(
      await run(BINARY.toString("base64url"), ["encoding.base64url-decode"], ["encoding.to-hex"]),
    ).toBe(BINARY_HEX);
  });

  it("still rejects input that is not Base64", async () => {
    await expect(run("!!!not-base64!!!", ["base64.decode"])).rejects.toThrow(/Invalid Base64/);
  });
});

describe("fix 4: bytes survive between encoding steps", () => {
  it.each([
    ["encoding.from-hex", "encoding.to-hex", BINARY_HEX],
    ["encoding.from-hex", "encoding.to-hex", ALL_BYTES.toString("hex").toUpperCase()],
    // Valid UTF-8 with a byte order mark, which TextDecoder drops by default
    ["encoding.from-hex", "encoding.to-hex", "EFBBBF41"],
    ["encoding.from-binary", "encoding.to-binary", "11111111 00000000 11111110"],
  ])("%s then %s returns the original (%#)", async (from, to, value) => {
    expect(await run(value, [from], [to])).toBe(value);
  });

  it.each([
    ["encoding.base32-encode", "encoding.base32-decode"],
    ["encoding.base58-encode", "encoding.base58-decode"],
    ["encoding.base62-encode", "encoding.base62-decode"],
    ["encoding.base85-encode", "encoding.base85-decode"],
    ["base64.encode", "base64.decode"],
    ["encoding.base64url-encode", "encoding.base64url-decode"],
  ])("%s and %s carry binary data", async (encode, decode) => {
    expect(
      await run(BINARY_HEX, ["encoding.from-hex"], [encode], [decode], ["encoding.to-hex"]),
    ).toBe(BINARY_HEX);
  });

  it("matches the standard Base64 of the bytes", async () => {
    expect(await run(BINARY_HEX, ["encoding.from-hex"], ["base64.encode"])).toBe(BINARY.toString("base64"));
  });

  it("treats text typed by the user as UTF-8", async () => {
    expect(await run("é", ["encoding.to-hex"])).toBe("C3A9");
  });

  it("uses the edited text, not stale bytes, after a text step", async () => {
    expect(await run("C3A9", ["encoding.from-hex"], ["text.uppercase"], ["encoding.to-hex"])).toBe("C389");
  });

  it("keeps the bytes across a disabled step", async () => {
    expect(
      await run(
        BINARY_HEX,
        ["encoding.from-hex"],
        ["text.uppercase", {}, { enabled: false }],
        ["encoding.to-hex"],
      ),
    ).toBe(BINARY_HEX);
  });

  it("keeps the bytes in per-line mode", async () => {
    const lines = `${BINARY.toString("base64")}\n${Buffer.from("é").toString("base64")}`;
    expect(
      await run(lines, ["base64.decode", {}, { applyPerLine: true }], ["encoding.to-hex"]),
    ).toBe(`${BINARY_HEX}0AC3A9`);
  });
});

describe("fix 5: hashes, HMAC and XOR work on the real bytes", () => {
  const sha256 = nodeCrypto.createHash("sha256").update(BINARY).digest("hex");

  it("SHA-256 digest", async () => {
    expect(await run(BINARY_HEX, ["encoding.from-hex"], ["hash.digest"])).toBe(sha256);
  });

  it.each([
    ["SHA-256", sha256],
    ["MD5", nodeCrypto.createHash("md5").update(BINARY).digest("hex")],
  ])("%s checksum", async (algorithm, expected) => {
    const output = await run(BINARY_HEX, ["encoding.from-hex"], ["checksum.calculate", { algorithm }]);
    expect(output.toLowerCase()).toBe(expected);
  });

  it("RIPEMD-160", async () => {
    // Taken from OpenSSL through Node
    const expected = nodeCrypto.createHash("ripemd160").update(BINARY).digest("hex");
    expect(await run(BINARY_HEX, ["encoding.from-hex"], ["hash.ripemd160"])).toBe(expected);
  });

  it("HMAC", async () => {
    const expected = nodeCrypto.createHmac("sha256", "key").update(BINARY).digest("hex");
    expect(await run(BINARY_HEX, ["encoding.from-hex"], ["crypto.hmac", { key: "key" }])).toBe(expected);
  });

  it.each(["base64", "hex"])("AES with a passphrase round-trips bytes through %s", async (format) => {
    const passphrase = "secret";
    expect(
      await run(
        BINARY_HEX,
        ["encoding.from-hex"],
        ["crypto.aes-encrypt", { passphrase, outputFormat: format }],
        ["crypto.aes-decrypt", { passphrase, inputFormat: format }],
        ["encoding.to-hex"],
      ),
    ).toBe(BINARY_HEX);
  });

  it("RSA round-trips bytes", async () => {
    const { publicKey, privateKey } = nodeCrypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    expect(
      await run(
        BINARY_HEX,
        ["encoding.from-hex"],
        ["crypto.rsa-encrypt", { publicKey }],
        ["crypto.rsa-decrypt", { privateKey }],
        ["encoding.to-hex"],
      ),
    ).toBe(BINARY_HEX);
  });

  it.each([
    ["logic.xor", { key: "" }],
    ["logic.xor", { key: "zz" }],
    ["logic.subtract", { value: 0 }],
  ])("%s with %j leaves the bytes as they are", async (id, params) => {
    expect(await run(BINARY_HEX, ["encoding.from-hex"], [id, params], ["encoding.to-hex"])).toBe(BINARY_HEX);
  });

  it("XOR with a high-byte key gives the right hex", async () => {
    const key = [0xde, 0xad, 0xbe, 0xef];
    const expected = Buffer.from("Attack").map((b, i) => b ^ key[i % 4]);
    expect(await run("Attack", ["logic.xor", { key: "DEADBEEF" }], ["encoding.to-hex"])).toBe(
      Buffer.from(expected).toString("hex").toUpperCase(),
    );
  });

  it("XOR twice restores Unicode text", async () => {
    const xor: StepSpec = ["logic.xor", { key: "DEADBEEF" }];
    expect(await run(UNICODE, xor, xor)).toBe(UNICODE);
  });

  it("Subtract wraps each byte", async () => {
    expect(
      await run("00FF", ["encoding.from-hex"], ["logic.subtract", { value: 1 }], ["encoding.to-hex"]),
    ).toBe("FFFE");
  });
});

describe("fix 6: raw compression output is honoured", () => {
  it.each([
    ["compression.gzip", "compression.gunzip", "1F8B"],
    ["compression.zlib", "compression.unzlib", "78"],
    ["compression.deflate", "compression.inflate", ""],
  ])("%s emits raw bytes that %s can read", async (compress, decompress, header) => {
    const raw: StepSpec = [compress, { outputEncoding: "latin1" }];
    const hex = await run(UNICODE, raw, ["encoding.to-hex"]);
    expect(hex).toMatch(new RegExp(`^${header}[0-9A-F]+$`));
    expect(await run(UNICODE, raw, [decompress, { inputEncoding: "latin1" }])).toBe(UNICODE);
    expect(
      await run(hex, ["encoding.from-hex"], [decompress, { inputEncoding: "latin1" }]),
    ).toBe(UNICODE);
  });
});

describe("fix 7: Octal and Decode JWT handle Unicode", () => {
  it("writes UTF-8 bytes in octal", async () => {
    expect(await run("é", ["encoding.to-octal"])).toBe("303 251");
  });

  it("round-trips Unicode text through octal", async () => {
    expect(await run(UNICODE, ["encoding.to-octal"], ["encoding.from-octal"])).toBe(UNICODE);
  });

  it("reads Unicode claims in a JWT", async () => {
    const segment = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const token = `${segment({ alg: "HS256" })}.${segment({ name: "José 🚀" })}.sig`;
    const output = await run(token, ["jwt.decode", { outputFormat: "payload-only" }]);
    expect(JSON.parse(output)).toEqual({ name: "José 🚀" });
  });
});

describe("fix 8: JavaScript Snippet errors stop the pipeline", () => {
  it.each([
    ["syntax error", "return ((("],
    ["runtime error", "throw new Error('boom')"],
  ])("reports a %s as a failed step", async (_label, code) => {
    const result = await runSteps("keep me", [["text.javascript-snippet", { code }], ["text.uppercase"]]);
    expect(result.success).toBe(false);
    expect(result.error).toContain("Error in script");
    expect(result.stepResults).toHaveLength(1);
    expect(result.output).toBe("keep me");
  });

  it("does the same when run as a single operation", async () => {
    const result = await executeSingleOperation("text.javascript-snippet", "keep me", { code: "return (((" });
    expect(result).toMatchObject({ success: false, output: "keep me" });
  });
});

describe("compression errors", () => {
  it.each(["compression.gunzip", "compression.unzlib", "compression.inflate"])("%s rejects bad input", async (id) => {
    await expect(run("not base64!", [id])).rejects.toThrow("Invalid Base64 input");
    await expect(run("/////w==", [id])).rejects.toThrow("Decompression failed");
    await expect(run("世界", [id, { inputEncoding: "latin1" }])).rejects.toThrow("not raw binary data");
  });

  it("explains when the browser has no compression support", async () => {
    const { CompressionStream, DecompressionStream } = g;
    delete g.CompressionStream;
    delete g.DecompressionStream;
    try {
      await expect(run("x", ["compression.gzip"])).rejects.toThrow("not supported");
      await expect(run("eA==", ["compression.gunzip"])).rejects.toThrow("not supported");
    } finally {
      Object.assign(g, { CompressionStream, DecompressionStream });
    }
  });
});

describe("crypto implementations agree on bytes", () => {
  const bytes = Buffer.from(BINARY_HEX, "hex");
  const core = jest.requireActual<typeof import("crypto")>("crypto");
  const fromHex: StepSpec = ["encoding.from-hex"];

  it("RIPEMD-160 matches Node when only the browser code is available", async () => {
    const expected = nodeCrypto.createHash("ripemd160").update(bytes).digest("hex");
    const createHash = jest.spyOn(core, "createHash").mockImplementation(() => {
      throw new Error("unavailable");
    });
    try {
      expect(await run(BINARY_HEX, fromHex, ["hash.ripemd160"])).toBe(expected);
      expect(createHash).toHaveBeenCalled();
    } finally {
      createHash.mockRestore();
    }
  });

  it("works without Web Crypto", async () => {
    const { publicKey, privateKey } = nodeCrypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    const original = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
    Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true, writable: true });
    try {
      expect(await run(BINARY_HEX, fromHex, ["hash.digest"])).toBe(
        nodeCrypto.createHash("sha256").update(bytes).digest("hex"),
      );
      expect(await run(BINARY_HEX, fromHex, ["crypto.hmac", { key: "k" }])).toBe(
        nodeCrypto.createHmac("sha256", "k").update(bytes).digest("hex"),
      );
      const passphrase = "secret";
      expect(
        await run(
          BINARY_HEX,
          fromHex,
          ["crypto.aes-encrypt", { passphrase }],
          ["crypto.aes-decrypt", { passphrase }],
          ["encoding.to-hex"],
        ),
      ).toBe(BINARY_HEX);
      expect(
        await run(
          BINARY_HEX,
          fromHex,
          ["crypto.rsa-encrypt", { publicKey }],
          ["crypto.rsa-decrypt", { privateKey }],
          ["encoding.to-hex"],
        ),
      ).toBe(BINARY_HEX);
    } finally {
      Object.defineProperty(globalThis, "crypto", original);
    }
  });

  it("From Octal reads codes above 377 as characters", async () => {
    expect(await run("110 20254", ["encoding.from-octal"])).toBe("H€");
  });
});
