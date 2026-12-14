import { detectFormat } from "../index";
import { TomlFormatDetector } from "../toml";

const lines = (stamp: (second: number) => string) =>
  [
    `${stamp(0)} DEBUG gateway handshake ok in 31ms`,
    `${stamp(2)} INFO  payment {"order":"ord_1001","status":"paid","total":129.5} worker=1`,
    `${stamp(7)} DEBUG gateway handshake ok in 35ms`,
    `${stamp(9)} ERROR payment {"order":"ord_1002","status":"failed","total":42} worker=2`,
  ].join("\n");

const pad = (n: number) => String(n).padStart(2, "0");

describe("application log detection", () => {
  test.each([
    ["ISO with Z", (s: number) => `2026-12-14T10:02:${pad(s)}Z`],
    ["ISO with offset", (s: number) => `2026-12-14T10:02:${pad(s)}.123+01:00`],
    ["space separated", (s: number) => `2026-12-14 10:02:${pad(s)}`],
    ["comma milliseconds", (s: number) => `2026-12-14 10:02:${pad(s)},456`],
    ["bracketed", (s: number) => `[2026-12-14 10:02:${pad(s)}]`],
  ])("detects a log with %s timestamps", (_name, stamp) => {
    expect(detectFormat(lines(stamp))).toBe("accesslog");
  });

  test("detects a short log without levels", () => {
    const content = [
      "2026-12-14T10:02:00Z server started",
      "2026-12-14T10:02:01Z listening on 8080",
      "2026-12-14T10:02:02Z ready",
    ].join("\n");

    expect(detectFormat(content)).toBe("accesslog");
  });

  test("detects a log with indented continuation lines", () => {
    const content = [
      "2026-12-14T10:02:00Z ERROR request failed",
      "    at PaymentService.charge (payment.js:88:11)",
      "    at async handler (server.js:12:3)",
      "2026-12-14T10:02:01Z INFO retrying",
    ].join("\n");

    expect(detectFormat(content)).toBe("accesslog");
  });

  test("leaves a timestamped CSV as CSV", () => {
    const content = [
      "2026-12-14 10:02:00,ERROR,42",
      "2026-12-14 10:02:01,INFO,7",
      "2026-12-14 10:02:02,INFO,9",
      "2026-12-14 10:02:03,WARN,3",
    ].join("\n");

    expect(detectFormat(content)).toBe("csv");
  });
});

describe("TOML datetime signal", () => {
  const detector = new TomlFormatDetector();

  test("ignores datetimes that are not values", () => {
    const content = [
      "Deploy notes",
      "started 2026-12-14 10:02 by the release job",
      "finished 2026-12-14 10:09 with 0 failures",
    ].join("\n");

    expect(detector.detect(content).match).toBe(false);
  });

  test("still counts datetime values", () => {
    const content = [
      "created = 2026-12-14T10:02:00Z",
      "updated = 2026-12-15T10:02:00Z",
      "retries = 3",
    ].join("\n");

    expect(detector.detect(content).match).toBe(true);
  });
});
