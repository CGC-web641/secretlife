import { describe, expect, it } from "vitest";
import { CloudflareEdgeLimiter, edgeLimitUnavailableCount, type RateLimitBinding } from "@/server/adapters/edge-limit/cloudflare";
import { FakeEdgeLimiter } from "@/server/adapters/edge-limit/fake";
import { EDGE_LIMITS } from "@/server/adapters/edge-limit/types";
import { MemoryLogger } from "@/server/lib/logger";
import { describeEdgeLimiterContract } from "@/tests/contracts/edge-limit.contract";

/** The Workers binding's documented behaviour: a counter per key within the period. */
function memoryBinding(limit: number): RateLimitBinding {
  const counts = new Map<string, number>();
  return {
    async limit({ key }) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= limit };
    },
  };
}

const silent = () => new MemoryLogger();

describeEdgeLimiterContract("fake", () => new FakeEdgeLimiter());

describeEdgeLimiterContract("cloudflare (in-memory bindings)", () => {
  const bindings = Object.fromEntries(Object.values(EDGE_LIMITS).map((g) => [g.binding, memoryBinding(g.limit)]));
  return new CloudflareEdgeLimiter({ binding: (name) => bindings[name], log: silent(), now: () => 0 });
});

describe("CloudflareEdgeLimiter fails open, loudly", () => {

  it("allows the request when the binding is missing, logging once a minute and counting every time", async () => {
    const log = new MemoryLogger();
    let now = 10_000_000;
    const limiter = new CloudflareEdgeLimiter({ binding: () => undefined, log, now: () => now });
    const before = edgeLimitUnavailableCount();
    expect(await limiter.check("auth", "auth:1.2.3.4")).toBe(true);
    expect(await limiter.check("auth", "auth:1.2.3.4")).toBe(true);
    now += 60_000;
    expect(await limiter.check("write", "write:1.2.3.4")).toBe(true);
    expect(edgeLimitUnavailableCount() - before).toBe(3);
    expect(log.entries.filter((e) => e.event === "edge_limit_unavailable")).toHaveLength(2);
  });

  it("allows the request when the binding throws", async () => {
    const log = new MemoryLogger();
    const broken: RateLimitBinding = { limit: async () => Promise.reject(new Error("binding down")) };
    const limiter = new CloudflareEdgeLimiter({ binding: () => broken, log, now: () => 20_000_000 });
    expect(await limiter.check("api", "api:1.2.3.4")).toBe(true);
  });
});
