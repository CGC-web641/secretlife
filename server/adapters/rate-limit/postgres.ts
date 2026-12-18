import "server-only";
import { sql } from "drizzle-orm";
import type { Clock } from "@/server/adapters/clock";
import { decide, windowStart, type RateLimitDecision, type RateLimiter, type RateLimitRule } from "@/server/adapters/rate-limit/types";
import type { Db } from "@/server/db/client";
import { rateLimits } from "@/server/db/schema";
import { sha256Hex } from "@/server/lib/crypto";

/**
 * Fixed-window limiter shared by all Worker isolates. One atomic upsert per hit. Keys are
 * hashed before storage because they often contain an IP address or email.
 * Old windows are deleted by the retention job.
 */
export class PostgresRateLimiter implements RateLimiter {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
  ) {}

  async hit(key: string, rule: RateLimitRule): Promise<RateLimitDecision> {
    const now = this.clock.now();
    const [row] = await this.db
      .insert(rateLimits)
      .values({ key: await sha256Hex(key), windowStart: windowStart(now, rule.windowSeconds), count: 1 })
      .onConflictDoUpdate({
        target: [rateLimits.key, rateLimits.windowStart],
        set: { count: sql`${rateLimits.count} + 1` },
      })
      .returning({ count: rateLimits.count });
    return decide(row?.count ?? 1, rule, now);
  }
}
