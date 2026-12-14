import { generatePythonClasses } from "../generatePythonClasses";

const byName = (json: unknown) =>
  Object.fromEntries(generatePythonClasses(json).map((c) => [c.className, c.code]));

describe("generatePythonClasses", () => {
  it("imports the other classes each file refers to", () => {
    const out = byName({ customer: { name: "a" }, id: 1 });

    expect(out.Root).toContain("from Customer import Customer\n");
    expect(out.Root).toContain("customer: Customer");
    expect(out.Customer).not.toContain("from Customer");
  });

  it("generates and imports a class for objects inside arrays", () => {
    const out = byName({ orders: [{ total: 1.5 }, { total: 2, note: "x" }] });

    expect(out.Root).toContain("orders: list[Orders]");
    expect(out.Root).toContain("from Orders import Orders\n");
    // fields from every item are included
    expect(out.Orders).toContain("total: float");
    expect(out.Orders).toContain("note: str");
    expect(Object.values(out).join("\n")).not.toContain("Object");
  });

  it("handles arrays nested in arrays", () => {
    const out = byName({ grid: [[{ x: 1 }]] });

    expect(out.Root).toContain("grid: list[list[Grid]]");
    expect(out.Grid).toContain("x: int");
  });

  it("quotes a self-reference instead of importing itself", () => {
    const out = byName({ node: { node: { id: 1 } } });

    expect(out.Node).toContain('node: "Node"');
    expect(out.Node).not.toContain("from Node");
  });

  it("avoids a circular import when two classes refer to each other", () => {
    const out = byName({ user: { posts: [{ user: { id: 1 } }] } });

    expect(out.User).toContain("from Posts import Posts\n");
    expect(out.Posts).toContain("if TYPE_CHECKING:\n    from User import User\n");
    expect(out.Posts).toContain('user: "User"');
  });

  it("keeps primitive types as they were", () => {
    const out = byName({ a: "s", b: 1, c: 1.5, d: true, e: null, f: [], g: ["x"] });

    expect(out.Root).toContain(
      "a: str\n    b: int\n    c: float\n    d: bool\n    e: None\n    f: list\n    g: list[str]",
    );
  });
});
