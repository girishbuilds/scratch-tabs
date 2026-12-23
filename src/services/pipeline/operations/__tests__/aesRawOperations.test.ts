import * as nodeCrypto from "crypto";
import "../../init";
import { run } from "../../testUtils";

describe("AES with a raw key", () => {
  const iv = "0f0e0d0c0b0a09080706050403020100";
  const key128 = "000102030405060708090a0b0c0d0e0f";
  const key256 = `${key128}101112131415161718191a1b1c1d1e1f`;

  // printf 'Attack at dawn' | openssl enc -aes-... -K ... -iv ... -base64
  it.each([
    ["CBC", key128, "tN04yZZ2uOyx0629Uq1XcA=="],
    ["CTR", key256, "M8WXWS8Yb0oHiqCr/Sw="],
  ])("%s matches OpenSSL", async (mode, key, encrypted) => {
    const params = { mode, key, iv };
    expect(await run("Attack at dawn", ["crypto.aes-raw-encrypt", params])).toBe(encrypted);
    expect(await run(encrypted, ["crypto.aes-raw-decrypt", params])).toBe("Attack at dawn");
  });

  it("GCM round-trips binary data", async () => {
    const params = { mode: "GCM", key: key256, iv: "000102030405060708090a0b" };
    expect(
      await run(
        "FF00FE80",
        ["encoding.from-hex"],
        ["crypto.aes-raw-encrypt", { ...params, outputFormat: "raw" }],
        ["crypto.aes-raw-decrypt", params],
        ["encoding.to-hex"],
      ),
    ).toBe("FF00FE80");
  });

  it("accepts Base64 keys and writes hex", async () => {
    const toBase64 = (hex: string) => Buffer.from(hex, "hex").toString("base64");
    const params = { key: toBase64(key128), iv: toBase64(iv), keyFormat: "base64" };
    expect(await run("Attack at dawn", ["crypto.aes-raw-encrypt", { ...params, outputFormat: "hex" }])).toBe(
      Buffer.from("tN04yZZ2uOyx0629Uq1XcA==", "base64").toString("hex"),
    );
  });

  it("accepts text keys", async () => {
    const params = { key: "0123456789abcdef", iv: "abcdef9876543210", keyFormat: "text" };
    expect(await run("hi", ["crypto.aes-raw-encrypt", params], ["crypto.aes-raw-decrypt", params])).toBe("hi");
  });

  it.each([
    [{ key: "", iv }, /Key is required/],
    [{ key: "00", iv }, /16, 24 or 32 bytes/],
    [{ key: key128, iv: "00" }, /IV must be 16 bytes/],
    [{ key: "xyz", iv }, /Key: Invalid hex/],
    [{ key: key256, iv }, /Decryption failed/],
  ])("explains bad settings (%#)", async (params, message) => {
    await expect(run("tN04yZZ2uOyx0629Uq1XcA==", ["crypto.aes-raw-decrypt", params])).rejects.toThrow(message);
  });
});

describe("AES-192 where the browser does not support it", () => {
  // Chrome rejects 24-byte keys when they are imported
  const data = Array.from({ length: 100 }, (_, i) => (i * 7) % 256);
  const hex = Buffer.from(data).toString("hex");
  const key = "8e73b0f7da0e6452c810f32b809079e562f8ead2522c6b7b";
  let spy: jest.SpyInstance;

  beforeEach(() => {
    spy = jest.spyOn(crypto.subtle, "importKey").mockRejectedValue(new Error("192-bit AES keys are not supported"));
  });
  afterEach(() => spy.mockRestore());

  it.each([
    ["CBC", "aes-192-cbc", "000102030405060708090a0b0c0d0e0f"],
    ["CTR", "aes-192-ctr", "ffffffffffffffffffffffffffffffff"],
    ["GCM", "aes-192-gcm", "000102030405060708090a0b"],
    ["GCM", "aes-192-gcm", "000102030405060708090a0b0c0d0e0f"],
  ])("%s matches Node (%s, IV %s)", async (mode, name, iv) => {
    const cipher = nodeCrypto.createCipheriv(name as "aes-192-gcm", Buffer.from(key, "hex"), Buffer.from(iv, "hex"));
    const parts = [cipher.update(Buffer.from(data)), cipher.final()];
    if (mode === "GCM") parts.push(cipher.getAuthTag());
    const expected = Buffer.concat(parts).toString("hex");
    const params = { mode, key, iv };

    expect(await run(hex, ["encoding.from-hex"], ["crypto.aes-raw-encrypt", { ...params, outputFormat: "hex" }])).toBe(
      expected,
    );
    const back = await run(expected, ["crypto.aes-raw-decrypt", params], ["encoding.to-hex"]);
    expect(back.toLowerCase()).toBe(hex);
  });

  it.each(["CBC", "GCM"])("%s rejects changed data", async (mode) => {
    const params = { mode, key, iv: "00".repeat(16) };
    await expect(run("00".repeat(32), ["crypto.aes-raw-decrypt", params])).rejects.toThrow(/Decryption failed/);
  });
});
