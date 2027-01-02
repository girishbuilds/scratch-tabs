import { applyPercent } from "../useCalculatorEngine";

describe("applyPercent", () => {
  it.each([
    ["50+10", "50+5"],
    ["200-15", "200-30"],
    ["200*10", "200*0.1"],
    ["50/20", "50/0.2"],
    ["0.1+10", "0.1+0.01"],
  ])("turns %s%% into %s", (expression, expected) => {
    expect(applyPercent(expression)).toBe(expected);
  });

  it.each(["", "10", "50+", "sin(5)", "2*3+4"])("leaves %j to the normal handling", (expression) => {
    expect(applyPercent(expression)).toBeNull();
  });
});
