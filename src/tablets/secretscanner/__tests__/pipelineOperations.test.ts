import "../pipelineOperations";
import { run } from "../../../services/pipeline/testUtils";

describe("Redact Secrets", () => {
  const input = "region=eu\nAWS_KEY=AKIAIOSFODNN7ABCDEFG\n";

  it("replaces secrets and keeps the rest", async () => {
    const output = await run(input, ["secrets.redact"]);
    expect(output).not.toContain("AKIAIOSFODNN7ABCDEFG");
    expect(output).toMatch(/^region=eu\nAWS_KEY=\[REDACTED_\w+\]\n$/);
  });

  it("reports findings without the secret", async () => {
    const report = await run(input, ["secrets.redact", { output: "report" }]);
    expect(report).toContain("Total findings: 1");
    expect(report).not.toContain("AKIAIOSFODNN7ABCDEFG");
  });
});
