import "../../init";
import { run, runSteps } from "../../testUtils";

const json = async (...args: Parameters<typeof run>) => JSON.parse(await run(...args));

describe("JSON Lines", () => {
  it("converts both ways", async () => {
    const lines = '{"a":1}\n[2]\n"three"';
    const array = await run(`${lines}\n\n`, ["jsonl.to-json"]);
    expect(JSON.parse(array)).toEqual([{ a: 1 }, [2], "three"]);
    expect(await run(array, ["json.to-jsonl"])).toBe(lines);
  });

  it("reads Windows line endings", async () => {
    expect(await json("1\r\n2\r\n", ["jsonl.to-json"])).toEqual([1, 2]);
  });

  it("names the bad line, or skips it with a warning", async () => {
    await expect(run('{"a":1}\noops', ["jsonl.to-json"])).rejects.toThrow(/Line 2/);
    const result = await runSteps('{"a":1}\noops', [["jsonl.to-json", { skipInvalid: true }]]);
    expect(JSON.parse(result.output)).toEqual([{ a: 1 }]);
    expect(result.stepResults[0].warning).toBe("Skipped 1 invalid line");
  });
});

describe("CSV columns", () => {
  const csv = 'id,name,note\n1,Ada,"a, ""b"""\n2,Bob,"two\nlines"';

  it("keeps columns in the given order", async () => {
    expect(await run(csv, ["csv.select-columns", { columns: "note, 0" }])).toBe(
      'note,id\n"a, ""b""",1\n"two\nlines",2',
    );
  });

  it("drops columns", async () => {
    expect(await run(csv, ["csv.select-columns", { columns: "note", mode: "drop" }])).toBe("id,name\n1,Ada\n2,Bob");
  });

  it("renames columns", async () => {
    expect((await run(csv, ["csv.rename-columns", { names: "id=user_id, name=first" }])).split("\n")[0]).toBe(
      "user_id,first,note",
    );
  });

  it("lists the columns when one is not found", async () => {
    await expect(run(csv, ["csv.select-columns", { columns: "nope" }])).rejects.toThrow(
      'Column "nope" not found. Columns: id, name, note',
    );
  });
});

describe("Group CSV Rows", () => {
  const csv = "country,status,amount\nUK,paid,0.1\nFR,paid,5\nUK,paid,0.2\nUK,open,n/a";

  it("counts by several columns", async () => {
    expect(await run(csv, ["csv.group-by", { groupBy: "country, status" }])).toBe(
      "country,status,count\nUK,paid,2\nFR,paid,1\nUK,open,1",
    );
  });

  it.each([
    ["sum", "0.3"],
    ["average", "0.15"],
    ["min", "0.1"],
    ["max", "0.2"],
  ])("calculates the %s and warns about text", async (aggregate, expected) => {
    const result = await runSteps(csv, [["csv.group-by", { groupBy: "country", aggregate, column: "amount" }]]);
    expect(result.output).toBe(`country,${aggregate}_amount\nUK,${expected}\nFR,5`);
    expect(result.stepResults[0].warning).toBe("Ignored 1 value that is not a number");
  });
});

describe("table errors", () => {
  const csv = "a,b\n1,2";

  it.each([
    ["csv.select-columns", { columns: "" }, /at least one column/],
    ["csv.rename-columns", { names: "a" }, /old=new/],
    ["csv.group-by", { groupBy: "" }, /at least one column/],
    ["csv.group-by", { groupBy: "a", aggregate: "sum" }, /Choose the column/],
    ["csv.group-by", { groupBy: "a", aggregate: "nope" }, /Unknown calculation/],
    ["json.to-jsonl", {}, /Invalid JSON/],
  ])("%s with %j", async (id, params, message) => {
    await expect(run(csv, [id, params])).rejects.toThrow(message);
  });

  it("supports other delimiters and a value that is not an array", async () => {
    expect(await run("a;b\n1;2", ["csv.select-columns", { columns: "b", delimiter: ";" }])).toBe("b\n2");
    expect(await run('{"a": 1}', ["json.to-jsonl"])).toBe('{"a":1}');
  });
});

describe("CSV values stay exact", () => {
  const total = (values: string[], aggregate = "sum") =>
    run(["k,v", ...values.map((v) => `a,${v}`)].join("\n"), [
      "csv.group-by",
      { groupBy: "k", aggregate, column: "v" },
    ]).then((csv) => csv.split("\n")[1]);

  it.each([
    ["sum", Array(100).fill("0.1"), "10"],
    ["sum", ["1234567890123457", "2"], "1234567890123459"],
    ["sum", ["9223372036854775807", "1"], "9223372036854775808"],
    ["sum", ["1.5e3", "-0.25", "+.5"], "1500.25"],
    ["max", ["9223372036854775807", "1"], "9223372036854775807"],
    ["min", ["-0.10", "2"], "-0.1"],
    ["average", ["1", "2", "2"], "1.666666666667"],
    ["average", ["-1", "-2"], "-1.5"],
  ])("%s of %j", async (aggregate, values, expected) => {
    expect(await total(values as string[], aggregate)).toBe(`a,${expected}`);
  });

  it("ignores hex, which spreadsheets treat as text", async () => {
    expect(await total(["0x10", "1"])).toBe("a,1");
  });
});

describe("CSV layout stays intact", () => {
  it("reads a tab-separated file whose first header is blank", async () => {
    const tsv = "\tQ1\tQ2\nNorth\t1\t2\nSouth\t3\t4";
    expect(await run(tsv, ["csv.select-columns", { columns: "Q1", delimiter: "\t" }])).toBe("Q1\n1\n3");
    expect(await run("a\tb\n1\t", ["csv.select-columns", { columns: "b, a", delimiter: "\t" }])).toBe("b\ta\n\t1");
  });

  it("keeps rows that are blank in a single column", async () => {
    const steps = ["csv.group-by", { groupBy: "note" }] as const;
    const select = ["csv.select-columns", { columns: "note" }] as const;
    expect(await run("id,note\n1,\n2,x\n3,\n", [...select], [...steps])).toBe("note,count\n,2\nx,1");
  });

  it("still ignores blank lines around and inside a wider table", async () => {
    expect(await run("\uFEFF\n\na,b\r\n\r\n1,2\r\n\r\n", ["csv.select-columns", { columns: "a" }])).toBe("a\n1");
  });

  it("accepts quoted column names anywhere in the list", async () => {
    const csv = 'x,"T, U","say ""hi"""\n1,2,3';
    expect(await run(csv, ["csv.select-columns", { columns: 'x, "T, U" , "say ""hi"""' }])).toBe(csv);
    expect(await run(csv, ["csv.rename-columns", { names: 'x=y, "T, U"="V, W"' }])).toBe(
      'y,"V, W","say ""hi"""\n1,2,3',
    );
  });

  it("asks for names when renaming nothing", async () => {
    await expect(run("a\n1", ["csv.rename-columns", { names: " " }])).rejects.toThrow(/at least one/);
  });
});

describe("large numbers in JSON", () => {
  it("are written back unchanged", async () => {
    const lines = '{"id":9223372036854775807,"n":[9007199254740993,1e400,0.1234567890123456789,1.5]}';
    const array = await run(lines, ["jsonl.to-json", { indent: 0 }]);
    expect(array).toBe(`[${lines}]`);
    expect(await run(array, ["json.to-jsonl"])).toBe(lines);
  });

  it("does not touch digits inside strings", async () => {
    const lines = String.raw`{"a":"9007199254740993","b":"\" 9007199254740993"}`;
    expect(await run(lines, ["jsonl.to-json", { indent: 0 }])).toBe(`[${lines}]`);
  });

  it("accepts a byte order mark", async () => {
    expect(await run('\uFEFF{"a":1}', ["jsonl.to-json", { indent: 0 }])).toBe('[{"a":1}]');
    expect(await run("\uFEFF[1]", ["json.to-jsonl"])).toBe("1");
  });
});
