import { scanSecrets } from "../engine/scanEngine";

describe("secret scanner engine", () => {
  it("detects provider tokens and produces redacted output", () => {
    const input = [
      "OPENAI_API_KEY=sk-abcdefghijklmnopqrstuvwxyz1234567890",
      "GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz1234567890",
    ].join("\n");

    const result = scanSecrets(input);

    expect(result.findings).toHaveLength(2);
    expect(result.findings.map((finding) => finding.provider)).toEqual(expect.arrayContaining(["OpenAI", "GitHub"]));
    expect(result.redactedContent).toContain("[REDACTED_OPENAI_");
    expect(result.redactedContent).toContain("[REDACTED_GITHUB_");
    expect(result.redactedContent).not.toContain("abcdefghijklmnopqrstuvwxyz1234567890");
  });

  it("detects private key blocks as critical private key findings", () => {
    const input = `-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASC
-----END PRIVATE KEY-----`;

    const result = scanSecrets(input);

    expect(result.findings[0]).toMatchObject({
      provider: "Private Key",
      severity: "critical",
      reason: "private-key-block",
    });
    expect(result.summary.privateKeys).toBe(1);
  });

  it("marks diff added-line findings", () => {
    const input = "+GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz1234567890";
    const result = scanSecrets(input);
    expect(result.findings[0].addedLine).toBe(true);
    expect(result.summary.addedLineFindings).toBe(1);
  });

  it("reduces obvious placeholders to info findings", () => {
    const result = scanSecrets("GITHUB_TOKEN=ghp_example_placeholder_token_1234567890");
    expect(result.findings[0].reason).toBe("likely-placeholder");
    expect(result.findings[0].severity).toBe("info");
  });

  it("decodes JWT metadata locally", () => {
    const token = [
      btoa(JSON.stringify({ alg: "none", typ: "JWT" })).replace(/=/g, ""),
      btoa(JSON.stringify({ iss: "issuer", sub: "subject", iat: 1, exp: 9999999999 })).replace(/=/g, ""),
      "signaturepart",
    ].join(".");

    const result = scanSecrets(`Authorization: Bearer ${token}`);
    const jwtFinding = result.findings.find((finding) => finding.provider === "JWT");

    expect(jwtFinding?.metadata).toMatchObject({
      algorithm: "none",
      issuer: "issuer",
      subject: "subject",
      algNone: true,
    });
  });

  it("classifies npm, Google OAuth, and Discord webhook values as provider findings", () => {
    const input = [
      "NPM_TOKEN=npm_aBcDeFgHiJkLmNoPqRsTuVwXyZ1234567890",
      "GOOGLE_TOKEN=ya29.a0AfB_byC1234567890abcdefghijklmnopqrstuvwxyz_-",
      "DISCORD_WEBHOOK=https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_123456",
    ].join("\n");

    const result = scanSecrets(input);

    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ provider: "npm", type: "npm access token", severity: "critical" }),
        expect.objectContaining({ provider: "Google", type: "Google OAuth access token", severity: "critical" }),
        expect.objectContaining({ provider: "Discord", type: "Discord webhook URL", severity: "critical" }),
      ]),
    );
  });

  it("detects Redis URIs with embedded password-only credentials", () => {
    const input = "REDIS_URI=redis://:p4ssw0rd_redis_9988@redis-cluster.local:6379/0";

    const result = scanSecrets(input);

    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: "Database",
          type: "Database URL with credentials",
          severity: "critical",
          reason: "credential-url",
        }),
      ]),
    );
    expect(result.redactedContent).toContain("[REDACTED_DATABASE_");
    expect(result.redactedContent).not.toContain("p4ssw0rd_redis_9988");
  });

  it("detects Kubernetes Secret data values by decoding base64 entries", () => {
    const input = [
      "apiVersion: v1",
      "kind: Secret",
      "metadata:",
      "  name: leaked",
      "data:",
      "  username: YWRtaW4=",
      "  password: U3VwZXJTZWNyZXRQYXNzd29yZDEyMyE=",
    ].join("\n");

    const result = scanSecrets(input);

    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: "Kubernetes",
          type: "Kubernetes Secret data value",
          reason: "base64-decoded-secret",
          severity: "high",
          metadata: expect.objectContaining({ key: "password", decodedPreview: "Supe...23!" }),
        }),
      ]),
    );
    expect(result.redactedContent).toContain("[REDACTED_KUBERNETES_");
    expect(result.redactedContent).not.toContain("U3VwZXJTZWNyZXRQYXNzd29yZDEyMyE=");
  });

  it("does not flag URL API paths as credential pair passwords", () => {
    // The word "user" in function generateToken(user) triggered the credential-pair
    // regex which then scanned 160 chars ahead and matched api/v1/notify as user/pass.
    const input = [
      "function generateToken(user) {",
      "  return jwt.sign({ id: user.id }, JWT_SECRET);",
      "}",
      "app.post('/api/v1/notify', async (req, res) => {",
      "  // handler code",
      "});",
    ].join("\n");

    const result = scanSecrets(input);
    const credPairFindings = result.findings.filter((f) => f.ruleId === "credential-pair-password");
    expect(credPairFindings).toHaveLength(0);
  });

  it("prefers Google Cloud over generic Private Key when GCP service account JSON is scanned", () => {
    // Both private-key-block (Generic) and google-service-account-private-key (Google Cloud)
    // share reason "private-key-block" giving them the same base priority. Without the +1 bump
    // for non-generic providers, the generic rule wins because it appears first in secretRules.
    // Use actual newlines inside the JSON value so the google-service-account regex can match.
    const input = `{
  "type": "service_account",
  "project_id": "my-project",
  "private_key": "-----BEGIN RSA PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASC
-----END RSA PRIVATE KEY-----",
  "client_email": "sa@my-project.iam.gserviceaccount.com"
}`;

    const result = scanSecrets(input);
    const pkFindings = result.findings.filter((f) => f.reason === "private-key-block");
    expect(pkFindings.length).toBeGreaterThan(0);
    expect(pkFindings[0].provider).toBe("Google Cloud");
    expect(pkFindings[0].ruleId).toBe("google-service-account-private-key");
  });

  it("does not flag HTTP URL strings as high-entropy tokens", () => {
    // The URL https://discord.com/api/webhooks/... had enough characters and variety
    // to exceed the Shannon entropy threshold when the preceding quote was the regex boundary.
    const input = `await axios.post('https://discord.com/api/webhooks/1234567890/notareatoken', data)`;

    const result = scanSecrets(input);
    const urlEntropyFindings = result.findings.filter(
      (f) => f.ruleId === "high-entropy-token" && (f.value.startsWith("http") || f.value.startsWith("//")),
    );
    expect(urlEntropyFindings).toHaveLength(0);
  });

  it("detects AWS secret access keys with critical severity", () => {
    // aws-access-key-id exists but the 40-char secret key had no specific rule and
    // fell through to the generic secret-assignment (lower confidence, no AWS provider).
    // Avoid the AWS docs fake key which contains "EXAMPLE" and trips placeholder detection.
    const input = "AWS_SECRET_ACCESS_KEY=xK4mP9vQ2wZ8nB7cL3hF6jR1sT5eY0aI/+Nggmxk";
    const result = scanSecrets(input);
    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: "AWS",
          ruleId: "aws-secret-access-key",
          severity: "critical",
          confidence: "high",
        }),
      ]),
    );
  });

  it("detects Discord bot tokens distinct from webhook URLs", () => {
    // The token format [MN][base64]{23-25}.[base64]{6}.[base64]{27} had no rule;
    // raw bot tokens were only caught by the generic high-entropy fallback.
    const token = "Naaaaaaaaaaaaaaaaaaaaaaaa.GAbcde.aBcDeFgHiJkLmNoPqRsTuVwXyZ_";
    const result = scanSecrets(`DISCORD_TOKEN=${token}`);
    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: "Discord",
          ruleId: "discord-bot-token",
          severity: "critical",
          confidence: "high",
        }),
      ]),
    );
  });

  it("detects punctuation-heavy secret assignments in redacted repository dumps", () => {
    const input = [
      "AWS_ACCESS_KEY_ID=[REDACTED_AWS_1]",
      "GITHUB_PERSONAL_ACCESS_TOKEN=[REDACTED_GITHUB_6]",
      'const JWT_SECRET = "v9y$B&E)H@McQfTjWnZr4u7x!z%C*F-J";',
      'const ADMIN_DASHBOARD_PASS = "admin12345";',
      'crm_api_key = "[REDACTED_GENERIC_9]"',
      "TestUser / Welcome2TheJungle!@#",
    ].join("\n");

    const result = scanSecrets(input);

    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "Secret-like assignment",
          reason: "secret-name-context",
          severity: "high",
          value: "v9y$B&E)H@McQfTjWnZr4u7x!z%C*F-J",
        }),
      ]),
    );
    expect(result.findings).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ value: expect.stringContaining("[REDACTED_") }),
      ]),
    );
  });

  it("detects prose username and password credential pairs", () => {
    const input =
      "If you need to debug locally, you can use the following test user credentials:\nTestUser / Welcome2TheJungle!@#";

    const result = scanSecrets(input);

    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "Credential pair password",
          provider: "Generic",
          severity: "high",
          reason: "secret-name-context",
          value: "Welcome2TheJungle!@#",
          metadata: expect.objectContaining({ username: "TestUser" }),
        }),
      ]),
    );
    expect(result.redactedContent).toContain("TestUser / [REDACTED_GENERIC_");
  });
});

describe("secrets in structured text", () => {
  const LONG = "Ab3".repeat(240);

  it.each([
    ["JSON", '{\n  "password": "Winter-2026!",\n  "user": "app"\n}', ["Winter-2026!"]],
    ["one-line JSON", '{"apiKey":"k3y-abcd-9911","token":"tok_12345abcde","n":1}', ["k3y-abcd-9911", "tok_12345abcde"]],
    ["single quotes", "{'password': 'Winter-2026!'}", ["Winter-2026!"]],
    ["JSON inside a string", String.raw`{"body":"{\"password\":\"Winter-2026!\"}"}`, ["Winter-2026!"]],
    ["an escaped quote", String.raw`password = "abcdefghij\"KLMNOPQRS"`, ["abcdefghij", "KLMNOPQRS"]],
    ["a quote in an unquoted value", "PASSWORD=abcdefghij'KLMNOPQRS", ["abcdefghij", "KLMNOPQRS"]],
    ["a token inside a longer value", `API_SECRET="prefixsecret-ghp_${"aB3dE6".repeat(6)}-suffixsecret"`, ["prefixsecret", "ghp_", "suffixsecret"]],
    ["a connection string", `CONNECTION_STRING="Server=db;Pwd=Tr0ub4dor&3x;AccountKey=${"aB3d".repeat(20)}=="`, ["Tr0ub4dor", "aB3daB3d"]],
    ["a long session token", `{"SessionToken": "${LONG}"}`, [LONG.slice(0, 20), LONG.slice(-20)]],
    ["a short password", "DB_PASSWORD=hunter2", ["hunter2"]],
    ["a short password in JSON", '{"password":"hunter2"}', ["hunter2"]],
    ["curl -u", "curl -u admin:Tr0ub4dor&3x https://a.test", ["Tr0ub4dor&3x"]],
    ["a command option", "mysql --password Tr0ub4dor&3x -h db", ["Tr0ub4dor&3x"]],
    ["XML", "<password>Tr0ub4dor&amp;3x</password>", ["Tr0ub4dor"]],
    ["a bearer header", "Authorization: Bearer abc123def456ghi7", ["abc123def456ghi7"]],
    ["a Shopify token", `shpat_${"0a1b2c3d".repeat(4)}`, ["0a1b2c3d"]],
  ])("redacts %s", (_name, input, secrets) => {
    const { redactedContent } = scanSecrets(input);
    for (const secret of secrets) expect(redactedContent).not.toContain(secret);
    expect(redactedContent).toContain("[REDACTED_");
  });

  it("redacts the value, not the name, when they are the same", () => {
    expect(scanSecrets("password=password").redactedContent).toBe("password=[REDACTED_GENERIC_1]");
  });

  it("keeps JSON valid", () => {
    const input = '{"password":"Win\\"ter-2026","url":"https://a.test/?token=abcdefghijk","next":"kept"}';
    const output = JSON.parse(scanSecrets(input).redactedContent);
    expect(output.next).toBe("kept");
    expect(output.password).toMatch(/^\[REDACTED_/);
  });

  it.each([
    '{"author": "Somebody Longname", "authority": "https-example"}',
    '{"tokenizer": "cl100k_base_x"}',
    '{"hasPassword": true, "password": null, "passwordMinLength": 12}',
    "interface Login { password: string; }",
    "Your password must be long. Password: at least 12 characters.",
  ])("leaves %s alone", (input) => {
    expect(scanSecrets(input).redactedContent).toBe(input);
  });
});
