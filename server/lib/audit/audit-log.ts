import "server-only";
import type { Tx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";

export interface AuditEntry {
  /** Dotted, lowercase: `<entity>.<verb>`, e.g. `order.stage_changed`, `admin.login_failed`. */
  readonly action: string;
  readonly entityType: string;
  readonly entityId?: string;
  /** Before/after values and reasons. No personal data beyond ids. */
  readonly details?: Readonly<Record<string, unknown>>;
}

/** Writes audit rows. Always called inside the same transaction as the change it records (R-5). */
export interface AuditLog {
  record(tx: Tx, rc: RequestContext, entry: AuditEntry): Promise<void>;
}
