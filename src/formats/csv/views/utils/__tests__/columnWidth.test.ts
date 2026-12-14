import { estimateColumnWidth, MAX_COLUMN_WIDTH } from "../columnWidth";

describe("estimateColumnWidth", () => {
  it("is narrower than the cap for short content", () => {
    expect(estimateColumnWidth("total", ["129.50", "42.00"])).toBeLessThan(MAX_COLUMN_WIDTH);
  });

  it("leaves room in the header for the name and its buttons", () => {
    const width = estimateColumnWidth("id", ["1"]);

    // sort, statistics, add, duplicate, delete and filter buttons need about 150px
    expect(width).toBeGreaterThanOrEqual(170);
  });

  it("grows with a longer header name", () => {
    expect(estimateColumnWidth("customer_reference", ["1"])).toBeGreaterThan(
      estimateColumnWidth("id", ["1"]),
    );
  });

  it("grows with longer cell values", () => {
    expect(estimateColumnWidth("note", ["a fairly long cell value here"])).toBeGreaterThan(
      estimateColumnWidth("note", ["a"]),
    );
  });

  it("never exceeds the cap", () => {
    expect(estimateColumnWidth("x".repeat(200), ["y".repeat(500)])).toBe(MAX_COLUMN_WIDTH);
  });
});
