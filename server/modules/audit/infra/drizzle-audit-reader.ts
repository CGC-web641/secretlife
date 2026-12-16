import "server-only";
import { and, desc, eq, gte, like, lt, or, type SQL } from "drizzle-orm";
import type { DbOrTx } from "@/server/db/client";
import { auditLog } from "@/server/db/schema";
import type { AuditCursor, AuditFilter, AuditReader, AuditRecord } from "../ports";

/** `_` is a LIKE wildcard; the input schema allows only [a-z0-9_.], so only `_` needs escaping. */
const escapeLike = (prefix: string): string => prefix.replaceAll("\\", "\\\\").replaceAll("_", "\\_").replaceAll("%", "\\%");

function conditions(filter: AuditFilter, cursor: AuditCursor | null): SQL[] {
  const where: (SQL | undefined)[] = [
    filter.actorType ? eq(auditLog.actorType, filter.actorType) : undefined,
    filter.actorId ? eq(auditLog.actorId, filter.actorId) : undefined,
    filter.action ? like(auditLog.action, `${escapeLike(filter.action)}%`) : undefined,
    filter.entityType ? eq(auditLog.entityType, filter.entityType) : undefined,
    filter.entityId ? eq(auditLog.entityId, filter.entityId) : undefined,
    filter.from ? gte(auditLog.occurredAt, filter.from) : undefined,
    filter.to ? lt(auditLog.occurredAt, filter.to) : undefined,
    cursor ? or(lt(auditLog.occurredAt, cursor.occurredAt), and(eq(auditLog.occurredAt, cursor.occurredAt), lt(auditLog.id, cursor.id))) : undefined,
  ];
  return where.filter((c): c is SQL => c !== undefined);
}

/** Reads `audit_log` newest first through `audit_log_occurred_at_idx` (or the entity index). */
export class DrizzleAuditReader implements AuditReader {
  async list(db: DbOrTx, filter: AuditFilter, page: { readonly cursor: AuditCursor | null; readonly limit: number }): Promise<AuditRecord[]> {
    const rows = await db
      .select({
        id: auditLog.id, occurredAt: auditLog.occurredAt, actorType: auditLog.actorType, actorId: auditLog.actorId, action: auditLog.action,
        entityType: auditLog.entityType, entityId: auditLog.entityId, requestId: auditLog.requestId, ip: auditLog.ip, details: auditLog.details,
      })
      .from(auditLog)
      .where(and(...conditions(filter, page.cursor)))
      .orderBy(desc(auditLog.occurredAt), desc(auditLog.id))
      .limit(page.limit);
    return rows;
  }
}
