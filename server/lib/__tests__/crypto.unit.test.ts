import { describe, expect, it } from "vitest";
import { base64UrlDecode, base64UrlEncode, hmacSha256Hex, sha256Hex, timingSafeEqual } from "@/server/lib/crypto";

describe("sha256Hex", () => {
  it("matches the known digest of 'abc'", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("hashes bytes the same as the equivalent string", async () => {
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(await sha256Hex("abc"));
  });
});

describe("hmacSha256Hex", () => {
  it("matches RFC 4231 test case 2", async () => {
    expect(await hmacSha256Hex("Jefe", "what do ya want for nothing?")).toBe(
      "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
    );
  });
});

describe("timingSafeEqual", () => {
  it("accepts identical strings", () => {
    expect(timingSafeEqual("abc123", "abc123")).toBe(true);
  });

  it("rejects strings that differ in one character", () => {
    expect(timingSafeEqual("abc123", "abc124")).toBe(false);
  });

  it("rejects a prefix of the expected value", () => {
    expect(timingSafeEqual("abc", "abc123")).toBe(false);
    expect(timingSafeEqual("", "a")).toBe(false);
  });
});

describe("base64url", () => {
  it("round-trips arbitrary bytes without padding or unsafe characters", () => {
    const bytes = Uint8Array.from([0, 255, 251, 239, 190, 62, 63, 1]);
    const encoded = base64UrlEncode(bytes);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(base64UrlDecode(encoded)).toEqual(bytes);
  });

  it("returns null for malformed input", () => {
    expect(base64UrlDecode("abc$")).toBeNull();
    expect(base64UrlDecode("a")).toBeNull();
  });
});
