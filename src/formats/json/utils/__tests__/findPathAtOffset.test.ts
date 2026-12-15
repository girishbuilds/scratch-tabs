import { parse } from "json-source-map";
import { findPathAtOffset } from "../findPathAtOffset";

describe("findPathAtOffset", () => {
  const text = JSON.stringify(
    { orders: [{ customer: { name: "Ann" } }, { "a/b": 1, "0": 2 }] },
    null,
    2,
  );
  const { data, pointers } = parse(text);
  const pathAt = (needle: string) => findPathAtOffset(data, pointers, text.indexOf(needle));

  it("returns the deepest path under a key or a value", () => {
    expect(pathAt('"name"')).toBe("orders[0].customer.name");
    expect(pathAt('"Ann"')).toBe("orders[0].customer.name");
    expect(pathAt('"customer"')).toBe("orders[0].customer");
  });

  it("unescapes keys and only brackets array indexes", () => {
    expect(pathAt('"a/b"')).toBe("orders[1].a/b");
    expect(pathAt('"0"')).toBe("orders[1].0");
  });

  it("returns an empty path at the root", () => {
    expect(findPathAtOffset(data, pointers, 0)).toBe("");
  });
});
