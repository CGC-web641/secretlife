import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ConflictError, NotFoundError } from "@/server/lib/errors";
import type { AdminGuard } from "./admin-guard";
import type { AdminUserRecord, AdminUserRepository } from "./ports";
import type { AdminUserDto, ChangeRoleInput } from "./schemas";
import type { AdminSessionManager } from "./session-manager";

const LAST_OWNER = "There must always be at least one active owner.";

export interface StaffDirectoryDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly guard: AdminGuard;
  readonly users: AdminUserRepository;
  readonly sessions: AdminSessionManager;
}

/** Staff list, role changes and disabling accounts. Owner only. */
export class StaffDirectoryService {
  constructor(private readonly d: StaffDirectoryDeps) {}

  /** Every staff member. @throws ForbiddenError for designers. */
  async listUsers(rc: RequestContext): Promise<AdminUserDto[]> {
    await this.d.guard.requireRole(rc, "owner");
    return (await this.d.users.listAll(this.d.db)).map(toDto);
  }

  /**
   * Changes a staff member's role and signs them out everywhere, so the new role applies at once.
   * @throws ForbiddenError (designer), NotFoundError, ConflictError (would leave no active owner).
   */
  async changeRole(rc: RequestContext, input: ChangeRoleInput): Promise<void> {
    await this.d.guard.requireRole(rc, "owner");
    const userId = input.userId as AdminUserId;
    await this.d.tx.run(async (tx) => {
      const user = await this.target(tx, userId);
      if (user.role === input.role) return;
      if (user.role === "owner") await this.assertNotLastOwner(tx, user);
      await this.d.users.setRole(tx, userId, input.role, this.d.clock.now());
      await this.d.sessions.revokeAllForUser(tx, userId);
      await this.d.audit.record(tx, rc, {
        action: "auth.user.role_changed", entityType: "admin_user", entityId: userId, details: { from: user.role, to: input.role },
      });
    });
  }

  /**
   * Disables a staff account and ends its sessions. Accounts are never deleted (audit history).
   * @throws ForbiddenError (designer), NotFoundError, ConflictError (last active owner).
   */
  async disableUser(rc: RequestContext, userIdInput: string): Promise<void> {
    await this.d.guard.requireRole(rc, "owner");
    const userId = userIdInput as AdminUserId;
    await this.d.tx.run(async (tx) => {
      const user = await this.target(tx, userId);
      if (user.status === "disabled") return;
      if (user.role === "owner") await this.assertNotLastOwner(tx, user);
      await this.d.users.setStatus(tx, userId, "disabled", this.d.clock.now());
      await this.d.sessions.revokeAllForUser(tx, userId);
      await this.d.audit.record(tx, rc, { action: "auth.user.disabled", entityType: "admin_user", entityId: userId, details: { from: user.status } });
    });
  }

  private async target(tx: Tx, userId: AdminUserId): Promise<AdminUserRecord> {
    const user = await this.d.users.findById(tx, userId);
    if (!user) throw new NotFoundError();
    return user;
  }

  /** Locks the active owners, so two owners can't demote or disable each other at the same time. */
  private async assertNotLastOwner(tx: Tx, user: AdminUserRecord): Promise<void> {
    const owners = await this.d.users.lockActiveOwnerIds(tx);
    const others = owners.filter((id) => id !== user.id);
    if (user.status === "active" && others.length === 0) throw new ConflictError(LAST_OWNER);
  }
}

function toDto(user: AdminUserRecord): AdminUserDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    status: user.status,
    totpEnabled: user.totpEnabled,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
  };
}
