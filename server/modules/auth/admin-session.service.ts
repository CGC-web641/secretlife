import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import { ANONYMOUS, type Actor, type RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { NotFoundError } from "@/server/lib/errors";
import type { AdminGuard } from "./admin-guard";
import type { AdminSessionRecord, AdminSessionRepository } from "./ports";
import type { AdminIdentityDto, AdminSessionDto } from "./schemas";
import { hashSessionToken, type AdminSessionManager } from "./session-manager";

export interface AdminSessionDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly guard: AdminGuard;
  readonly repository: AdminSessionRepository;
  readonly sessions: AdminSessionManager;
}

/** Who is signed in, plus the "Security" settings: list, revoke, sign out everywhere. */
export class AdminSessionService {
  constructor(private readonly d: AdminSessionDeps) {}

  /**
   * The actor for a staff cookie: an admin only for a live, MFA-verified session of an active
   * staff member; anonymous otherwise (including password-only sessions). Never throws for a
   * bad cookie.
   */
  async resolve(raw: string | undefined): Promise<{ readonly actor: Actor; readonly identity: AdminIdentityDto | null }> {
    if (!raw) return { actor: ANONYMOUS, identity: null }; // No cookie: no database work at all.
    const live = await this.d.sessions.read(this.d.db, raw);
    if (!live?.session.mfaVerified) return { actor: ANONYMOUS, identity: null };
    const { user } = live;
    return {
      actor: { type: "admin", id: user.id, role: user.role },
      identity: { id: user.id, name: user.name, email: user.email, role: user.role },
    };
  }

  /** Ends the session behind this cookie (full or password-only). Public and idempotent. */
  async logout(rc: RequestContext, raw: string | undefined): Promise<void> {
    const live = await this.d.sessions.read(this.d.db, raw);
    if (!live) return;
    await this.d.tx.run(async (tx) => {
      await this.d.sessions.revoke(tx, live.session);
      await this.d.audit.record(tx, rc, { action: "auth.logout", entityType: "admin_user", entityId: live.user.id, details: { scope: "this_session" } });
    });
  }

  /** Signs the current staff member out on every device. Staff only. */
  async logoutAll(rc: RequestContext): Promise<void> {
    const actor = this.d.guard.requireAdmin(rc);
    await this.d.tx.run(async (tx) => {
      await this.d.sessions.revokeAllForUser(tx, actor.id);
      await this.d.audit.record(tx, rc, { action: "auth.logout", entityType: "admin_user", entityId: actor.id, details: { scope: "all_sessions" } });
    });
  }

  /** The current staff member's live sessions, newest first; `current` marks this browser. */
  async listSessions(rc: RequestContext, raw: string | undefined): Promise<AdminSessionDto[]> {
    const actor = this.d.guard.requireAdmin(rc);
    const currentHash = raw ? await hashSessionToken(raw) : null;
    const current = currentHash ? await this.d.repository.findByIdHash(this.d.db, currentHash) : null;
    const rows = await this.d.repository.listLive(this.d.db, actor.id, this.d.clock.now());
    return rows.map((row) => toDto(row, row.id === current?.id));
  }

  /**
   * Revokes one of the current staff member's own sessions.
   * @throws NotFoundError for another person's session or one that has already ended.
   */
  async revokeSession(rc: RequestContext, sessionId: string): Promise<void> {
    const actor = this.d.guard.requireAdmin(rc);
    await this.d.tx.run(async (tx) => {
      if (!(await this.d.repository.revoke(tx, actor.id, sessionId, this.d.clock.now()))) throw new NotFoundError();
      await this.d.audit.record(tx, rc, { action: "auth.session.revoked", entityType: "admin_user", entityId: actor.id, details: { sessionId } });
    });
  }
}

function toDto(row: AdminSessionRecord, current: boolean): AdminSessionDto {
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    ip: row.ip,
    userAgent: row.userAgent,
    current,
  };
}
