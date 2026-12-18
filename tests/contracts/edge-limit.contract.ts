import { describe, expect, it } from "vitest";
import { EDGE_LIMITS, type EdgeLimiter } from "@/server/adapters/edge-limit/types";

/** Behaviour every EdgeLimiter shares (Liskov): run against each implementation. */
export function describeEdgeLimiterContract(name: string, create: () => EdgeLimiter): void {
  describe(`EdgeLimiter contract: ${name}`, () => {
    it("allows a key up to its group's limit, then refuses it", async () => {
      const limiter = create();
      const results: boolean[] = [];
      for (let i = 0; i < EDGE_LIMITS.auth.limit + 2; i += 1) results.push(await limiter.check("auth", "auth:203.0.113.9"));
      expect(results.filter(Boolean)).toHaveLength(EDGE_LIMITS.auth.limit);
      expect(results.slice(-2)).toEqual([false, false]);
    });

    it("counts keys and groups separately", async () => {
      const limiter = create();
      for (let i = 0; i < EDGE_LIMITS.auth.limit; i += 1) await limiter.check("auth", "auth:203.0.113.9");
      expect(await limiter.check("auth", "auth:203.0.113.9")).toBe(false);
      expect(await limiter.check("auth", "auth:198.51.100.7")).toBe(true);
      expect(await limiter.check("api", "api:203.0.113.9")).toBe(true);
    });

    it("gives each group its configured budget", async () => {
      const limiter = create();
      for (const [group, { limit }] of Object.entries(EDGE_LIMITS) as [keyof typeof EDGE_LIMITS, { limit: number }][]) {
        let allowed = 0;
        for (let i = 0; i < limit + 1; i += 1) if (await limiter.check(group, `${group}:x`)) allowed += 1;
        expect({ group, allowed }).toEqual({ group, allowed: limit });
      }
    });
  });
}
