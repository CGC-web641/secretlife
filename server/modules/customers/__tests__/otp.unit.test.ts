import { describe, expect, it } from "vitest";
import { SeededRandom, type Random } from "@/server/adapters/random";
import { hmacSha256Hex } from "@/server/lib/crypto";
import { HmacSha256 } from "@/server/lib/hmac";
import {
  attemptsLeftAfterWrong,
  checkOtp,
  generateOtpCode,
  hashOtpCode,
  normalizeOtpCode,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
  type OtpState,
} from "@/server/modules/customers/domain/otp";
import { TEST_AUTH_SECRET } from "@/tests/setup/test-container";

const hmac = new HmacSha256(TEST_AUTH_SECRET);
const ISSUED = new Date("2026-12-10T08:00:00.000Z");

function state(overrides: Partial<OtpState> = {}): OtpState {
  return { codeHash: "a".repeat(64), attempts: 0, maxAttempts: OTP_MAX_ATTEMPTS, expiresAt: new Date(ISSUED.getTime() + OTP_TTL_MS), consumedAt: null, ...overrides };
}

/** Returns the given 4-byte words in order (for testing the rejection step). */
class ScriptedRandom implements Random {
  constructor(private readonly words: number[]) {}
  uuid(): string {
    return "00000000-0000-4000-8000-000000000000";
  }
  token(): string {
    return "";
  }
  bytes(count: number): Uint8Array {
    const out = new Uint8Array(count);
    new DataView(out.buffer).setUint32(0, this.words.shift() ?? 0);
    return out;
  }
}

describe("OTP codes", () => {
  it("are always exactly 6 digits", () => {
    const random = new SeededRandom(1);
    for (let i = 0; i < 2_000; i++) expect(generateOtpCode(random)).toMatch(/^[0-9]{6}$/);
  });

  it("are uniformly random: every leading digit and every last digit appears about equally often", () => {
    const random = new SeededRandom(2);
    const first = new Array<number>(10).fill(0);
    const last = new Array<number>(10).fill(0);
    const n = 50_000;
    for (let i = 0; i < n; i++) {
      const code = generateOtpCode(random);
      const a = Number(code[0]);
      const b = Number(code[5]);
      first[a] = (first[a] ?? 0) + 1;
      last[b] = (last[b] ?? 0) + 1;
    }
    // Expected 5,000 each; a fair source stays well inside ±6 % at this sample size.
    for (const counts of [first, last]) for (const value of counts) expect(Math.abs(value - n / 10)).toBeLessThan(300);
  });

  it("redraws values in the biased top range instead of using modulo", () => {
    // 0xFFFFFFFF is above the unbiased limit, so it is skipped; 123456 is used as is.
    expect(generateOtpCode(new ScriptedRandom([0xffffffff, 123_456]))).toBe("123456");
    expect(generateOtpCode(new ScriptedRandom([7]))).toBe("000007");
  });

  it("accept spaces or a dash when typed or pasted", () => {
    expect(normalizeOtpCode("123 456")).toBe("123456");
    expect(normalizeOtpCode("123-456")).toBe("123456");
    expect(normalizeOtpCode("12345")).toBeNull();
    expect(normalizeOtpCode("12345a")).toBeNull();
  });
});

describe("OTP storage", () => {
  it("stores only an HMAC-SHA-256 (with AUTH_SECRET), bound to the purpose and email", async () => {
    const hash = await hashOtpCode(hmac, { purpose: "verify_email", email: "a@example.test", code: "123456" });
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("123456");
    const key = Uint8Array.from(atob(TEST_AUTH_SECRET), (ch) => ch.charCodeAt(0));
    expect(hash).toBe(await hmacSha256Hex(key, "otp:verify_email:a@example.test:123456"));
    expect(await hashOtpCode(hmac, { purpose: "reset_password", email: "a@example.test", code: "123456" })).not.toBe(hash);
    expect(await hashOtpCode(hmac, { purpose: "verify_email", email: "b@example.test", code: "123456" })).not.toBe(hash);
  });

  it("refuses an HMAC key shorter than 32 bytes", () => {
    expect(() => new HmacSha256(btoa("short"))).toThrow(/32 bytes/);
    expect(() => new HmacSha256("not base64!")).toThrow(/base64/);
  });
});

describe("checkOtp", () => {
  it("accepts the right code and rejects a wrong one (constant-time comparison of the hashes)", () => {
    expect(checkOtp(state(), "a".repeat(64), ISSUED)).toBe("ok");
    expect(checkOtp(state(), "b".repeat(64), ISSUED)).toBe("wrong");
    expect(checkOtp(state(), "a".repeat(63), ISSUED)).toBe("wrong");
  });

  it("expires at exactly 10:00 after issue", () => {
    expect(checkOtp(state(), "a".repeat(64), new Date(ISSUED.getTime() + OTP_TTL_MS - 1))).toBe("ok");
    expect(checkOtp(state(), "a".repeat(64), new Date(ISSUED.getTime() + OTP_TTL_MS))).toBe("expired");
  });

  it("counts attempts down and locks at 5, even for the right code", () => {
    expect(attemptsLeftAfterWrong(state({ attempts: 0 }))).toBe(4);
    expect(attemptsLeftAfterWrong(state({ attempts: 3 }))).toBe(1);
    expect(attemptsLeftAfterWrong(state({ attempts: 4 }))).toBe(0);
    expect(checkOtp(state({ attempts: 4 }), "a".repeat(64), ISSUED)).toBe("ok");
    expect(checkOtp(state({ attempts: 5 }), "a".repeat(64), ISSUED)).toBe("expired");
  });

  it("treats a used code as expired", () => {
    expect(checkOtp(state({ consumedAt: ISSUED }), "a".repeat(64), ISSUED)).toBe("expired");
  });
});
