import "server-only";
import { and, eq, gte, sql, sum } from "drizzle-orm";
import type { SecurityEvent } from "@/server/adapters/security-counters/buffer";
import type { DbOrTx } from "@/server/db/client";
import { cspReports, securityCounters } from "@/server/db/schema";
import type { CspReport } from "../domain/csp-report";
import type { CspReportRepository, SecurityCounterRepository } from "../ports";

export class DrizzleCspReportRepository implements CspReportRepository {
  async directiveSeen(db: DbOrTx, directive: string): Promise<boolean> {
    const rows = await db.select({ id: cspReports.id }).from(cspReports).where(eq(cspReports.directive, directive)).limit(1);
    return rows.length > 0;
  }

  async upsert(db: DbOrTx, report: CspReport, at: { readonly id: string; readonly now: Date }): Promise<void> {
    await db
      .insert(cspReports)
      .values({ id: at.id, ...report, count: 1, firstSeen: at.now, lastSeen: at.now })
      .onConflictDoUpdate({
        target: [cspReports.directive, cspReports.blockedUri, cspReports.documentUri],
        set: { count: sql`${cspReports.count} + 1`, lastSeen: at.now },
      });
  }
}

export class DrizzleSecurityCounterRepository implements SecurityCounterRepository {
  async add(db: DbOrTx, event: SecurityEvent, windowStart: Date, count: number): Promise<void> {
    await db
      .insert(securityCounters)
      .values({ event, windowStart, count })
      .onConflictDoUpdate({ target: [securityCounters.event, securityCounters.windowStart], set: { count: sql`${securityCounters.count} + ${count}` } });
  }

  async sumSince(db: DbOrTx, event: SecurityEvent, since: Date): Promise<number> {
    const [row] = await db
      .select({ total: sum(securityCounters.count) })
      .from(securityCounters)
      .where(and(eq(securityCounters.event, event), gte(securityCounters.windowStart, since)));
    return Number(row?.total ?? 0);
  }
}
