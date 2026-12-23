import "../pipelineOperations";
import { run } from "../../../services/pipeline/testUtils";

const json = async (...args: Parameters<typeof run>) => JSON.parse(await run(...args));

describe("cURL to JSON", () => {
  const parse = (command: string) => json(command, ["curl.to-json"]);

  it("reads a request copied from browser dev tools", async () => {
    expect(
      await parse(
        `curl 'https://api.test/v1/items?tag=a&tag=b' \\\n  -H 'Accept: */*' \\\n  -H "X-Quote: say \\"hi\\"" \\\n  -b 'sid=1' \\\n  --data-raw '{"name":"O'\\''Brien"}' \\\n  --compressed`,
      ),
    ).toEqual({
      method: "POST",
      url: "https://api.test/v1/items?tag=a&tag=b",
      query: { tag: ["a", "b"] },
      headers: {
        Accept: "*/*",
        "X-Quote": 'say "hi"',
        "Content-Type": "application/x-www-form-urlencoded",
      },
      cookies: "sid=1",
      body: { name: "O'Brien" },
      options: ["--compressed"],
    });
  });

  it("joins repeated data and applies joined options and auth", async () => {
    expect(await parse("curl -sXPUT -u me:p:w https://a.test -d x=1 --data-urlencode 'y=a b'")).toMatchObject({
      method: "PUT",
      auth: { username: "me", password: "p:w" },
      body: "x=1&y=a+b",
      options: ["-s"],
    });
  });

  it("moves data to the query with -G", async () => {
    expect(await parse("curl -G --url https://a.test -d q=1")).toEqual({
      method: "GET",
      url: "https://a.test?q=1",
      query: { q: "1" },
    });
  });

  it("understands --json, -I and $'...' quoting", async () => {
    expect(await parse(`curl --json '{"a":1}' https://a.test`)).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: { a: 1 },
    });
    expect(await parse("curl -I https://a.test")).toMatchObject({ method: "HEAD" });
    expect(await parse("curl https://a.test -d $'it\\'s\\u0021'")).toMatchObject({ body: "it's!" });
  });

  it("reads other header options, form fields and escapes", async () => {
    expect(
      await parse(`curl https://a.test -A bot -e https://ref.test --oauth2-bearer tok -F a=1 -F "b=\\$x" -u me -m 5 https\\ x`),
    ).toEqual({
      method: "POST",
      url: "https://a.test",
      headers: { "User-Agent": "bot", Referer: "https://ref.test", Authorization: "Bearer tok" },
      auth: { username: "me", password: "" },
      form: ["a=1", "b=$x"],
      options: ["-m 5"],
      otherUrls: ["https x"],
    });
  });

  it("keeps a body that only looks like JSON as text", async () => {
    expect(await parse("curl https://a.test -d '{oops'")).toMatchObject({ body: "{oops" });
  });

  it("reports an option without its value", async () => {
    await expect(parse("curl https://a.test -d")).rejects.toThrow("Option -d needs a value");
  });

  it.each(["wget https://a.test", "curl -H 'A: b'", "curl 'https://a.test"])("rejects %p", async (command) => {
    await expect(parse(command)).rejects.toThrow(/cURL command/);
  });
});

// Each expectation was checked by sending the command to a local server with curl 8.7.1
describe("matches what curl sends", () => {
  const parse = async (text: string) => JSON.parse(await run(text, ["curl.to-json"]));

  it.each([
    "--proto '=http' --tlsv1.2 -sSf",
    "-D headers.txt",
    "--dump-header headers.txt --output-dir /tmp",
    "-z 'Mon, 1 Jan 2024'",
    "--trace-ascii - --socks5 localhost:1080 -C - -U a:b",
  ])("finds the URL after %s", async (options) => {
    expect(await parse(`curl ${options} https://a.test/install.sh`)).toMatchObject({
      method: "GET",
      url: "https://a.test/install.sh",
    });
  });

  it("joins repeated cookies, and does not take a cookie file for a cookie", async () => {
    expect(await parse("curl https://a.test -b a=1 -b b=2")).toMatchObject({ cookies: "a=1;b=2" });
    const fromFile = await parse("curl https://a.test -b jar.txt");
    expect(fromFile.cookies).toBeUndefined();
    expect(fromFile.options).toEqual(["-b jar.txt"]);
  });

  it("keeps large numbers in a body", async () => {
    const output = await run(`curl https://a.test --json '{"id":12345678901234567890}'`, ["curl.to-json"]);
    expect(output).toContain('"id": 12345678901234567890');
  });

  it("uses PUT for uploads", async () => {
    expect(await parse("curl -T file.txt https://a.test/")).toMatchObject({ method: "PUT", options: ["-T file.txt"] });
  });

  it("handles empty, removed and overridden headers", async () => {
    expect((await parse("curl https://a.test -H 'X-Empty;' -H 'Accept:' -H 'User-Agent: x' -A y")).headers).toEqual({
      "X-Empty": "",
      "User-Agent": "x",
    });
    expect((await parse("curl https://a.test -d x -H 'Content-Type:'")).headers).toBeUndefined();
    expect((await parse("curl https://a.test -e r1 -H 'Referer: r2'")).headers).toEqual({ Referer: "r2" });
  });

  it("encodes --data-urlencode the same way", async () => {
    expect(await parse(`curl https://a.test --data-urlencode "a=b c!*'()~/é"`)).toMatchObject({
      body: "a=b+c%21%2A%27%28%29~%2F%C3%A9",
    });
  });

  it("lists further URLs", async () => {
    expect(await parse("curl https://a.test https://b.test")).toMatchObject({
      url: "https://a.test",
      otherUrls: ["https://b.test"],
    });
  });
});
