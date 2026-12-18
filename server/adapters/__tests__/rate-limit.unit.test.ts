import { describe, expect, it } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { MemoryRateLimiter } from "@/server/adapters/rate-limit/memory";
import { decide, enforceRateLimit, windowStart } from "@/server/adapters/rate-limit/types";
import { RateLimitedError } from "@/server/lib/errors";

describe("windowStart", () => {
  it("aligns to the window size", () => {
    expect(windowStart(new Date("2026-01-01T10:07:31Z"), 300).toISOString()).toBe("2026-01-01T10:05:00.000Z");
  });
});

describe("decide", () => {
  const rule = { limit: 2, windowSeconds: 60 };
  const now = new Date("2026-01-01T10:00:45Z");

  it("allows up to the limit and reports what's left", () => {
    expect(decide(1, rule, now)).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
    expect(decide(2, rule, now)).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });
  });

  it("blocks past the limit until the window ends", () => {
    expect(decide(3, rule, now)).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 15 });
  });
});

describe("enforceRateLimit", () => {
  it("throws RateLimitedError with Retry-After once over the limit", async () => {
    const limiter = new MemoryRateLimiter(new FakeClock("2026-01-01T10:00:50Z"));
    const rule = { limit: 1, windowSeconds: 60 };
    await enforceRateLimit(limiter, "login:ip", rule);
    const error = await enforceRateLimit(limiter, "login:ip", rule).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAfterSeconds).toBe(10);
  });
});
