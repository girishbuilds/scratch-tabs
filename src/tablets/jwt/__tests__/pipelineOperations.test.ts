import * as nodeCrypto from "crypto";
import "../pipelineOperations";
import { run, runSteps } from "../../../services/pipeline/testUtils";

// The browser build is ES modules only, which Jest cannot load here
jest.mock("jose", () => jest.requireActual("../../../../node_modules/jose/dist/node/cjs/index.js"));

describe("Verify JWT", () => {
  // jsdom's TextEncoder returns arrays from another realm, which jose rejects
  beforeAll(() => {
    const encode = TextEncoder.prototype.encode;
    jest.spyOn(TextEncoder.prototype, "encode").mockImplementation(function (this: TextEncoder, text) {
      return Uint8Array.from(encode.call(this, text));
    });
  });
  afterAll(() => jest.restoreAllMocks());

  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const hs256 = (payload: object, secret: string) => {
    const body = `${b64({ alg: "HS256" })}.${b64(payload)}`;
    return `${body}.${nodeCrypto.createHmac("sha256", secret).update(body).digest("base64url")}`;
  };

  it("accepts the right secret and rejects a wrong one", async () => {
    const token = hs256({ sub: "1" }, "s3cret");
    expect(await run(`Bearer ${token}`, ["jwt.verify", { key: "s3cret" }])).toBe("Valid signature");
    expect(await run(token, ["jwt.verify", { key: "wrong" }])).toMatch(/^Invalid: /);
  });

  it("verifies ES256 with a public key", async () => {
    const { publicKey, privateKey } = nodeCrypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    const body = `${b64({ alg: "ES256" })}.${b64({ sub: "1" })}`;
    const signature = nodeCrypto.sign("sha256", Buffer.from(body), { key: privateKey, dsaEncoding: "ieee-p1363" });
    const key = publicKey.export({ type: "spki", format: "pem" }) as string;
    expect(await run(`${body}.${signature.toString("base64url")}`, ["jwt.verify", { key }])).toBe("Valid signature");
  });

  it("rejects a token forged by using a public key as the HMAC secret", async () => {
    for (const type of ["rsa", "ec"] as const) {
      const { publicKey } =
        type === "rsa"
          ? nodeCrypto.generateKeyPairSync("rsa", { modulusLength: 2048 })
          : nodeCrypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
      const pem = String(publicKey.export({ type: "spki", format: "pem" })).trim();
      const body = pem.split("\n").slice(1, -1).join("");
      const jwk = JSON.stringify(publicKey.export({ format: "jwk" }));
      for (const [secret, keyType] of [[pem, "text"], [body, "text"], [jwk, "text"], [body, "base64"]]) {
        const content = [{ alg: "HS256" }, { admin: true }]
          .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
          .join(".");
        const hmacKey = keyType === "base64" ? Buffer.from(secret, "base64") : secret;
        const forged = `${content}.${nodeCrypto.createHmac("sha256", hmacKey).update(content).digest("base64url")}`;
        expect(await run(forged, ["jwt.verify", { key: secret, keyType }])).toMatch(/^Invalid: .*public key/);
      }
    }
  });

  it("can stop the pipeline on a bad signature", async () => {
    const token = hs256({ sub: "1" }, "s3cret");
    expect(await run(token, ["jwt.verify", { key: "s3cret", output: "token" }])).toBe(token);
    await expect(run(token, ["jwt.verify", { key: "wrong", output: "token" }])).rejects.toThrow(/Invalid JWT/);
  });

  it("warns when a valid token has expired", async () => {
    const result = await runSteps(hs256({ exp: 1 }, "s3cret"), [["jwt.verify", { key: "s3cret" }]]);
    expect(result.output).toBe("Valid signature");
    expect(result.stepResults[0].warning).toMatch(/expired/);
  });
});
