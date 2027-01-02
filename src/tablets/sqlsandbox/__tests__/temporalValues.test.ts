import { getTemporalFormatters } from "../engine/temporalValues";

const field = (name: string, type: string) => ({ name, type: { toString: () => type } });

describe("getTemporalFormatters", () => {
  const formatters = getTemporalFormatters({
    schema: {
      fields: [
        field("closed_at", "Date32<DAY>"),
        field("created", "Timestamp<MICROSECOND>"),
        field("revenue", "Int32"),
      ],
    },
  });

  it("shows dates as dates", () => {
    expect(formatters.get("closed_at")?.(1768435200000)).toBe("2026-01-15");
  });

  it("shows timestamps with a time, and milliseconds only when there are any", () => {
    expect(formatters.get("created")?.(1768469400000)).toBe("2026-01-15 09:30:00");
    expect(formatters.get("created")?.(1768469400123)).toBe("2026-01-15 09:30:00.123");
  });

  it("leaves empty values and other columns alone", () => {
    expect(formatters.get("closed_at")?.(null)).toBeNull();
    expect(formatters.has("revenue")).toBe(false);
  });
});
