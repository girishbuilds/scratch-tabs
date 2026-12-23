import "../pipelineOperations";
import "../../../tablets/base64/pipelineOperations";
import { run } from "../../../services/pipeline/testUtils";

// openssl req -x509 -newkey ec ... -subj "/CN=pipeline.test/O=Scratch"
const CERTIFICATE = `-----BEGIN CERTIFICATE-----
MIIB2jCCAX+gAwIBAgIUaySK6tq5DJ855h39GZ3OvsoxzOYwCgYIKoZIzj0EAwIw
KjEWMBQGA1UEAwwNcGlwZWxpbmUudGVzdDEQMA4GA1UECgwHU2NyYXRjaDAgFw0y
NjEyMjMxNDM4MTRaGA8yMTI2MTEyOTE0MzgxNFowKjEWMBQGA1UEAwwNcGlwZWxp
bmUudGVzdDEQMA4GA1UECgwHU2NyYXRjaDBZMBMGByqGSM49AgEGCCqGSM49AwEH
A0IABOqZzYxVTDmBRci402jpwSPNzv0RXNhoatAXikubhNRcP2x6wJQO1vV9aFsE
6MVv4mPP8N7/IDMnf9m9bJRKnKijgYAwfjAdBgNVHQ4EFgQUw9Fxokl6YESqxq0S
ESOKq0TjoOUwHwYDVR0jBBgwFoAUw9Fxokl6YESqxq0SESOKq0TjoOUwDwYDVR0T
AQH/BAUwAwEB/zArBgNVHREEJDAigg1waXBlbGluZS50ZXN0ghF3d3cucGlwZWxp
bmUudGVzdDAKBggqhkjOPQQDAgNJADBGAiEAs+S6/9TT8xEMaO4yXbb8/vSDfKPG
vP/FqZCiwAO9lMQCIQCODCI6/gG16ZfLaifaUfUyLmAzB1yp5FXYQYqAggL5vQ==
-----END CERTIFICATE-----`;
const FINGERPRINT = "8A:F1:5B:A7:17:CD:1D:FA:FB:05:FD:B7:0B:AC:63:D8:56:76:0F:19:DC:9E:70:B0:9A:DC:CA:56:FF:0D:A2:E9";

const json = async (...args: Parameters<typeof run>) => JSON.parse(await run(...args));

describe("Decode Certificate", () => {
  it("reads a PEM certificate", async () => {
    expect(await json(CERTIFICATE, ["pem.decode"])).toMatchObject({
      type: "CERTIFICATE",
      subject: { CN: "pipeline.test", O: "Scratch" },
      subjectAltNames: [
        { type: "DNS", value: "pipeline.test" },
        { type: "DNS", value: "www.pipeline.test" },
      ],
      isSelfSigned: true,
      expired: false,
      sha256Fingerprint: FINGERPRINT,
    });
  });

  it("reads DER bytes from the previous step", async () => {
    const der = CERTIFICATE.replace(/-----[^-]+-----|\s/g, "");
    expect(await json(der, ["base64.decode"], ["pem.decode"])).toMatchObject({ sha256Fingerprint: FINGERPRINT });
  });

  it("never prints private keys", async () => {
    const key = "-----BEGIN PRIVATE KEY-----\nc2VjcmV0\n-----END PRIVATE KEY-----";
    const output = await run(key, ["pem.decode"]);
    expect(output).toContain("PRIVATE_KEY");
    expect(output).not.toContain("c2VjcmV0");
  });

  it("lists every block in a bundle", async () => {
    const other = "-----BEGIN DH PARAMETERS-----\nMAA=\n-----END DH PARAMETERS-----";
    const csr = "-----BEGIN CERTIFICATE REQUEST-----\nMAA=\n-----END CERTIFICATE REQUEST-----";
    const blocks = await json([CERTIFICATE, csr, other].join("\n"), ["pem.decode"]);
    expect(blocks.map((block: { type: string }) => block.type)).toEqual(["CERTIFICATE", "CSR", "OTHER"]);
  });

  it("rejects other text", async () => {
    await expect(run("hello", ["pem.decode"])).rejects.toThrow(/No PEM blocks/);
  });
});

describe("Decode Certificate details", () => {
  // openssl req -x509 ... -addext "keyUsage=critical,..."
  const RSA_LEAF = `-----BEGIN CERTIFICATE-----
MIIDFTCCAf2gAwIBAgIUDAukfVU7rKro/ZkVS+XM92EwQRUwDQYJKoZIhvcNAQEL
BQAwEjEQMA4GA1UEAwwHa3UudGVzdDAeFw0yNjEyMjMxNTUxNDNaFw0zNjEyMjAx
NTUxNDNaMBIxEDAOBgNVBAMMB2t1LnRlc3QwggEiMA0GCSqGSIb3DQEBAQUAA4IB
DwAwggEKAoIBAQC1SP2m+2mcH9MSci6tMYzgmxA7C6ceq8WXb4uK1gM7FMcHaLb6
L3WXZyt7q/gB367ZWpiJHxW96pdWvej+hf+2Cp2SDqSvrabk76onc951ceKUBEtS
+vhtCYTR5hpINa5tRTVGhS8Hu5TW6j+rG+jloQdm0h5/ytXCLAi/VGdTCBP1MU10
t5oxCio7UyAC+u1xbuWdEbieMc9WB2aPnyvOWIkS0ibztjgSvYhiFHhRtSahTfT6
JFjvFUHGYq99ka6LowYnpwVpMJe/9/IAGGwLoBpW/yxI56hZi6fm59WEdefwoF0o
NcxwwXkdbpH0mlas4IYFRWeaiLbV+SHjRwkTAgMBAAGjYzBhMB0GA1UdDgQWBBQ8
VOUXtxhIg5iqiV0EtABBCLQrKjAfBgNVHSMEGDAWgBQ8VOUXtxhIg5iqiV0EtABB
CLQrKjAPBgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIFoDANBgkqhkiG9w0B
AQsFAAOCAQEAVelbGupZk6/x3rXG+DvEcCnr/EvLWyK/Tyn+2wReZpAEIrdj2L8E
P27FDlD2hrSb0ePk2mJ1sb7sLbDPi1A6ItPFYyZEMuyZV3u7ayr+EERyuTCfuuZA
hNJIl3r7SZNxqJc78xSRH1s9uzlIJvMC629pHNBtNeVUiOu2+2Pm4A8DM+WENhU7
I2kwOrjFOCkLftE7MJ/I96maVS2LetV3Cs5S1T/PqGXJIDuWe/fXhKxhp8MsnXSJ
sg7M+xd+/8GKjPQSirw/Zy4eMgl4sqlJGsUAphU8I6jujqaDpzdBjT3VQp9V8s1n
8EyWKaPPnm9UzVrehKPexj1U0qKGwlgQkw==
-----END CERTIFICATE-----`;
  const EC_CA = `-----BEGIN CERTIFICATE-----
MIIBiTCCAS+gAwIBAgIUeNR84j+riigiaieziR+Xv2OgqEIwCgYIKoZIzj0EAwIw
EjEQMA4GA1UEAwwHa3UudGVzdDAeFw0yNjEyMjMxNTUxNDNaFw0zNjEyMjAxNTUx
NDNaMBIxEDAOBgNVBAMMB2t1LnRlc3QwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNC
AASWgRVeVinpnFAqLS92iEbeBTLUSt9mjNuAuiYrjFI3Hvs63c9icFqIqja/Zo1t
ibtESE60/V7gJ2fAZSnGtO1oo2MwYTAdBgNVHQ4EFgQU8QGFb4SUinb7oS4aeZ5w
GkoO++4wHwYDVR0jBBgwFoAU8QGFb4SUinb7oS4aeZ5wGkoO++4wDwYDVR0TAQH/
BAUwAwEB/zAOBgNVHQ8BAf8EBAMCAYYwCgYIKoZIzj0EAwIDSAAwRQIhAOKWH03m
FPQy5pZ2BmoUXXh+novpIIraEBpVKhPOorg6AiAQj4pq9NMymaCHpoOV5jlnMukn
GXUeh75rBaSjh3br4A==
-----END CERTIFICATE-----`;

  it("lists key usage as openssl x509 does", async () => {
    expect((await json(RSA_LEAF, ["pem.decode"])).keyUsage).toEqual(["digitalSignature", "keyEncipherment"]);
    expect((await json(EC_CA, ["pem.decode"])).keyUsage).toEqual(["digitalSignature", "keyCertSign", "cRLSign"]);
  });

  it("rejects damaged certificates", async () => {
    const lines = RSA_LEAF.split("\n");
    const cut = [...lines.slice(0, 5), lines[lines.length - 1]].join("\n");
    const notBase64 = [lines[0], "!!!!", lines[lines.length - 1]].join("\n");
    await expect(run(cut, ["pem.decode"])).rejects.toThrow(/certificate is damaged or incomplete/i);
    await expect(run(notBase64, ["pem.decode"])).rejects.toThrow(/certificate is damaged or incomplete/i);
    await expect(run(`${EC_CA}\n${cut}`, ["pem.decode"])).rejects.toThrow(/Block 2/);
    const der = lines.slice(1, 5).join("");
    await expect(run(der, ["base64.decode"], ["pem.decode"])).rejects.toThrow(/damaged or incomplete/);
  });
});
