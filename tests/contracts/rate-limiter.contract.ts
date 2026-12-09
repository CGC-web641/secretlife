import { beforeEach, describe, expect, it } from "vitest";
import type { FakeClock } from "@/server/adapters/clock";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";

export interface RateLimiterFixture {
  readonly limiter: RateLimiter;
  readonly clock: FakeClock;
}

/** Behaviour every RateLimiter must share (Liskov): run against each implementation. */
export function describeRateLimiterContract(name: string, setup: () => Promise<RateLimiterFixture>): void {
  describe(`RateLimiter contract: ${name}`, () => {
    let fixture: RateLimiterFixture;
    const rule = { limit: 3, windowSeconds: 60 };

    beforeEach(async () => {
      fixture = await setup();
      fixture.clock.set("2026-02-14T03:00:10Z");
    });

    it("allows hits up to the limit, counting down remaining", async () => {
      const remaining: number[] = [];
      for (let i = 0; i < 3; i++) remaining.push((await fixture.limiter.hit("k", rule)).remaining);
      expect(remaining).toEqual([2, 1, 0]);
    });

    it("blocks the hit after the limit with the seconds left in the window", async () => {
      for (let i = 0; i < 3; i++) await fixture.limiter.hit("k", rule);
      await expect(fixture.limiter.hit("k", rule)).resolves.toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 50 });
    });

    it("starts a fresh count in the next window", async () => {
      for (let i = 0; i < 4; i++) await fixture.limiter.hit("k", rule);
      fixture.clock.advance(60_000);
      await expect(fixture.limiter.hit("k", rule)).resolves.toMatchObject({ allowed: true, remaining: 2 });
    });

    it("counts keys independently", async () => {
      for (let i = 0; i < 3; i++) await fixture.limiter.hit("a", rule);
      await expect(fixture.limiter.hit("b", rule)).resolves.toMatchObject({ allowed: true });
    });
  });
}
