import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import { AuditViewerService } from "./audit-viewer.service";
import { DrizzleAuditReader } from "./infra/drizzle-audit-reader";
import type { AuditViewerGuard } from "./ports";

// Public surface of the audit module (prompt 13): the owner's audit-log viewer. Writing audit
// entries stays in server/lib/audit (every module records through the AuditLog port).
export { AuditViewerService } from "./audit-viewer.service";

export interface AuditServices {
  readonly viewer: AuditViewerService;
}

export interface AuditModuleDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly guard: AuditViewerGuard;
}

export function createAuditModule(deps: AuditModuleDeps): AuditServices {
  return { viewer: new AuditViewerService(extendDeps(deps, { reader: new DrizzleAuditReader() })) };
}
