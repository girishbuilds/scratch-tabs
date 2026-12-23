import "../pipelineOperations";
import { run } from "../../../services/pipeline/testUtils";

describe("Convert Colours", () => {
  it.each([
    ["hex", "a{color:#f00;background:rgb(0, 128, 255);border-color:hsl(120 100% 25%)}", "a{color:#ff0000;background:#0080ff;border-color:#008000}"],
    ["rgb", "#ff000080 #abc", "rgba(255, 0, 0, 0.502) rgb(170, 187, 204)"],
    ["hsl", "#ff0000 rgba(0,0,255,.5)", "hsl(0, 100%, 50%) hsla(240, 100%, 50%, 0.5)"],
  ])("to %s", async (format, input, expected) => {
    expect(await run(input, ["colour.convert", { format }])).toBe(expected);
  });

  it("leaves other text alone", async () => {
    const input = "&#123; #12345 page#abc rgb(var(--x), 1, 2) #face-id";
    expect(await run(input, ["colour.convert"])).toBe(input);
  });
});
