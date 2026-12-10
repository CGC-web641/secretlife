import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import { ANONYMOUS, type Actor, type RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { NotFoundError } from "@/server/lib/errors";
import type { CustomerGuard } from "./customer-guard";
import { hashCustomerSessionToken, type CustomerSessionManager } from "./customer-session-manager";
import type { CustomerSessionRecord, CustomerSessionRepository } from "./ports";
import type { CustomerIdentityDto, CustomerSessionDto } from "./schemas";

export interface CustomerSessionDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly guard: CustomerGuard;
  readonly repository: CustomerSessionRepository;
  readonly sessions: CustomerSessionManager;
}

/** Who is signed in, plus Account → Security: list sessions, revoke one, sign out everywhere. */
export class CustomerSessionService {
  constructor(private readonly d: CustomerSessionDeps) {}

  /**
   * The actor for a customer cookie: a customer for a live session of an active account,
   * anonymous otherwise. Reads only the customer session table, so a staff cookie value can
   * never produce a customer (or the other way round). Never throws for a bad cookie.
   */
  async resolve(raw: string | undefined): Promise<{ readonly actor: Actor; readonly identity: CustomerIdentityDto | null }> {
    if (!raw) return { actor: ANONYMOUS, identity: null }; // No cookie: no database work at all.
    const live = await this.d.sessions.read(this.d.db, raw);
    if (!live) return { actor: ANONYMOUS, identity: null };
    const { customer } = live;
    const verified = customer.emailVerifiedAt !== null;
    return {
      actor: { type: "customer", id: customer.id, verified },
      identity: { id: customer.id, fullName: customer.fullName, email: customer.email, verified },
    };
  }

  /** Signs the customer out on every device, this one included. Customers only. */
  async logoutAll(rc: RequestContext): Promise<void> {
    const actor = this.d.guard.requireCustomer(rc);
    await this.d.tx.run(async (tx) => {
      await this.d.sessions.revokeAll(tx, actor.id);
      await this.d.audit.record(tx, rc, { action: "customer.logout", entityType: "customer", entityId: actor.id, details: { scope: "all_sessions" } });
    });
  }

  /** The customer's live sessions, most recently used first; `current` marks this browser. */
  async listSessions(rc: RequestContext, raw: string | undefined): Promise<CustomerSessionDto[]> {
    const actor = this.d.guard.requireCustomer(rc);
    const currentHash = raw ? await hashCustomerSessionToken(raw) : null;
    const current = currentHash ? await this.d.repository.findByIdHash(this.d.db, currentHash) : null;
    const rows = await this.d.repository.listLive(this.d.db, actor.id, this.d.clock.now());
    return rows.map((row) => toDto(row, row.id === current?.id));
  }

  /**
   * Ends one of the customer's own sessions.
   * @throws NotFoundError for another customer's session or one that has already ended.
   */
  async revokeSession(rc: RequestContext, sessionId: string): Promise<void> {
    const actor = this.d.guard.requireCustomer(rc);
    await this.d.tx.run(async (tx) => {
      if (!(await this.d.repository.revoke(tx, actor.id, sessionId, this.d.clock.now()))) throw new NotFoundError();
      await this.d.audit.record(tx, rc, { action: "customer.session.revoked", entityType: "customer", entityId: actor.id, details: { sessionId } });
    });
  }
}

function toDto(row: CustomerSessionRecord, current: boolean): CustomerSessionDto {
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    userAgent: row.userAgent,
    current,
  };
}
