import "server-only";
import type { TransactionManager } from "@/server/db/transaction";
import type { Actor, AdminRole, RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ForbiddenError, UnauthorizedError } from "@/server/lib/errors";

export type AdminActor = Extract<Actor, { readonly type: "admin" }>;

/**
 * Authorization for staff-only service methods (prompt 03 `guards.ts`). An admin actor only
 * exists for a session that passed MFA: a password-only session resolves to anonymous, so
 * every check below also enforces `{ mfa: true }`.
 */
export class AdminGuard {
  /** Read lazily: checking an actor needs no database; only auditing a denial does. */
  constructor(private readonly d: { readonly tx: TransactionManager; readonly audit: AuditLog }) {}

  /** Any signed-in staff member. Throws UnauthorizedError (401) otherwise. */
  requireAdmin(rc: RequestContext): AdminActor {
    if (rc.actor.type !== "admin") throw new UnauthorizedError();
    return rc.actor;
  }

  /**
   * A signed-in staff member with one of `roles`. 401 without a session; 403 (audited as
   * `authz.denied`) for the wrong role.
   */
  async requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<AdminActor> {
    const actor = this.requireAdmin(rc);
    if (roles.includes(actor.role)) return actor;
    await this.d.tx.run((tx) =>
      this.d.audit.record(tx, rc, {
        action: "authz.denied",
        entityType: "admin_user",
        entityId: actor.id,
        details: { role: actor.role, required: [...roles] },
      }),
    );
    throw new ForbiddenError();
  }
}
