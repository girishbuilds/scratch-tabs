import "../pipelineOperations";
import { run, runSteps } from "../../../services/pipeline/testUtils";

const json = async (...args: Parameters<typeof run>) => JSON.parse(await run(...args));

describe(".env to JSON", () => {
  it("converts variables", async () => {
    const input = '# comment\nexport A=1\nB="two words"\n\nC=';
    expect(await json(input, ["dotenv.to-json"])).toEqual({ A: "1", B: "two words", C: "" });
  });
});

describe(".env values", () => {
  const parse = async (text: string) => JSON.parse(await run(text, ["dotenv.to-json"]));

  // Values checked against Node's util.parseEnv
  it.each([
    ['A="hello" # note', { A: "hello" }],
    ["B=val #note", { B: "val" }],
    ["B='it # stays' #note", { B: "it # stays" }],
    ['KEY="-----BEGIN X-----\nabc=\ndef\n-----END X-----"\nC=1', { KEY: "-----BEGIN X-----\nabc=\ndef\n-----END X-----", C: "1" }],
    ['A="l1\\nl2"', { A: "l1\nl2" }],
    ["A='l1\\nl2'", { A: "l1\\nl2" }],
    ["A=`back tick`", { A: "back tick" }],
    ["export A = x=y ", { A: "x=y" }],
    ["A=1\r\nB=\r\nA=2", { A: "2", B: "" }],
    ["# c\n\nA=x\n  # D=1", { A: "x" }],
  ])("reads %j", async (text, expected) => {
    expect(await parse(text)).toEqual(expected);
  });

  it("keeps a # inside a value, as shells do", async () => {
    expect(await parse("A=p#ss\nU=https://a.test/#top")).toEqual({ A: "p#ss", U: "https://a.test/#top" });
  });

  it("keeps an unclosed quote on its own line", async () => {
    expect(await parse('A="oops\nB=1')).toEqual({ A: '"oops', B: "1" });
  });

  it("warns about lines it cannot read", async () => {
    const result = await runSteps("hello there\nA=1", [["dotenv.to-json"]]);
    expect(JSON.parse(result.output)).toEqual({ A: "1" });
    expect(result.stepResults[0].warning).toBe("Skipped 1 line that is not NAME=value");
  });
});
