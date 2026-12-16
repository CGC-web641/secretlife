import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { AuditActorType } from "@/shared/schemas/audit";

export interface AuditFilter {
  readonly actorType: AuditActorType | null;
  readonly actorId: string | null;
  /** Action prefix (`payment.` matches `payment.expired`). */
  readonly action: string | null;
  readonly entityType: string | null;
  readonly entityId: string | null;
  /** Half-open UTC window `[from, to)`; either end may be open. */
  readonly from: Date | null;
  readonly to: Date | null;
}

/** Position after the last row of a page (newest first). */
export interface AuditCursor {
  readonly occurredAt: Date;
  readonly id: string;
}

export interface AuditRecord {
  readonly id: string;
  readonly occurredAt: Date;
  readonly actorType: AuditActorType;
  readonly actorId: string | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly requestId: string;
  readonly ip: string | null;
  readonly details: Readonly<Record<string, unknown>>;
}

/** Read-only access to `audit_log` (append-only; writes go through `AuditLog.record`). */
export interface AuditReader {
  /** Newest first, after `cursor`, at most `limit` rows. */
  list(db: DbOrTx, filter: AuditFilter, page: { readonly cursor: AuditCursor | null; readonly limit: number }): Promise<AuditRecord[]>;
}

export interface AuditViewerGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<unknown>;
}
