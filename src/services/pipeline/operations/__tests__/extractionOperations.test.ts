import "../../init";
import { run } from "../../testUtils";

describe("Extract IPv6 Addresses", () => {
  it("finds every form", async () => {
    const text =
      "from 2001:db8::1: timeout, [fe80::1%eth0]:443 and ::1. Mapped ::ffff:192.0.2.1, full 2001:0db8:0:0:0:0:0:ff, again ::1";
    expect(await run(text, ["extract.ipv6"])).toBe(
      "2001:db8::1\nfe80::1\n::1\n::ffff:192.0.2.1\n2001:0db8:0:0:0:0:0:ff",
    );
  });

  it("ignores times, MAC addresses, code and bad addresses", async () => {
    const text = "10:02:07 aa:bb:cc:dd:ee:ff std::vector :: 1::2::3 1:2:3:4:5:6:7:8:9 ::ffff:999.0.0.1 192.0.2.1";
    expect(await run(text, ["extract.ipv6"])).toBe("");
  });
});

describe("Extract Hashes", () => {
  const md5 = "d41d8cd98f00b204e9800998ecf8427e";
  const sha1 = "da39a3ee5e6b4b0d3255bfef95601890afd80709";
  const sha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  const text = `${md5} sha1=${sha1}, ${sha256}. ${md5} ${sha1}0 z${md5}`;

  it("finds hashes by length", async () => {
    expect(await run(text, ["extract.hashes"])).toBe([md5, sha1, sha256].join("\n"));
    expect(await run(text, ["extract.hashes", { type: "SHA-1" }])).toBe(sha1);
    expect(await run(sha256, ["extract.hashes", { showType: true }])).toBe(`SHA-256: ${sha256}`);
  });
});
