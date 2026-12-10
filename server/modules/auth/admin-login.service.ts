import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import { enforceRateLimit } from "@/server/adapters/rate-limit/types";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { sha256Hex } from "@/server/lib/crypto";
import { UnauthorizedError } from "@/server/lib/errors";
import type { Outbox } from "@/server/lib/outbox/outbox";
import type { PasswordHasher } from "@/server/modules/identity-shared";
import type { AdminUserRecord, AdminUserRepository } from "./ports";
import type { LoginInput, LoginNext } from "./schemas";
import type { AdminSessionManager, SessionToken } from "./session-manager";

/** The one message for every login failure, so it never reveals whether an email exists. */
export const LOGIN_FAILED_MESSAGE = "That email and password don't match an active staff account.";

/** Prompt 03 lockout: per account and IP, per IP across emails, owner alert at 10 failures. */
export const LOGIN_LIMITS = {
  perAccountAndIp: { limit: 5, windowSeconds: 15 * 60 },
  perIp: { limit: 20, windowSeconds: 60 * 60 },
  alertAfterFailures: { limit: 10, windowSeconds: 60 * 60 },
} as const;

type FailureReason = "unknown_email" | "no_password" | "wrong_password" | "inactive";

/** A stable, non-reversible reference to an email for audit rows and alerts. */
export function emailFingerprint(email: string): Promise<string> {
  return sha256Hex(`admin-email:${email.trim().toLowerCase()}`);
}

export interface AdminLoginDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly rateLimiter: RateLimiter;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly hasher: PasswordHasher;
  readonly users: AdminUserRepository;
  readonly sessions: AdminSessionManager;
}

/** Password step of staff login (the MFA step is AdminMfaService). */
export class AdminLoginService {
  constructor(private readonly d: AdminLoginDeps) {}

  /**
   * Checks email and password and starts a short, password-only session.
   * Public (anyone may try); rate limited per account+IP and per IP.
   * @returns the session cookie value and whether to ask for a code or set up 2FA.
   * @throws RateLimitedError when locked out; UnauthorizedError (same message) for every failure.
   */
  async login(rc: RequestContext, input: LoginInput): Promise<{ readonly sessionToken: SessionToken; readonly next: LoginNext }> {
    const ip = rc.ip ?? "unknown";
    await enforceRateLimit(this.d.rateLimiter, `admin-login:ip:${ip}`, LOGIN_LIMITS.perIp);
    await enforceRateLimit(this.d.rateLimiter, `admin-login:account:${input.email}|${ip}`, LOGIN_LIMITS.perAccountAndIp);

    const user = await this.d.users.findByEmail(this.d.db, input.email);
    const reason = await this.check(user, input.password);
    if (reason !== null || user === null) {
      await this.recordFailure(rc, input.email, user, reason ?? "unknown_email");
      throw new UnauthorizedError(LOGIN_FAILED_MESSAGE);
    }
    const sessionToken = await this.d.tx.run(async (tx) => {
      const token = await this.d.sessions.create(tx, rc, user.id, false);
      await this.d.audit.record(tx, rc, { action: "auth.login.success", entityType: "admin_user", entityId: user.id, details: { step: "password" } });
      return token;
    });
    return { sessionToken, next: user.totpEnabled ? "totp" : "enrol_totp" };
  }

  /** Same work (one argon2id verify) whether or not the account exists. */
  private async check(user: AdminUserRecord | null, password: string): Promise<FailureReason | null> {
    if (user?.passwordHash == null) {
      await this.d.hasher.verifyDummy(password);
      return user === null ? "unknown_email" : "no_password";
    }
    const matches = await this.d.hasher.verify(user.passwordHash, password);
    if (!matches) return "wrong_password";
    return user.status === "active" ? null : "inactive";
  }

  private async recordFailure(rc: RequestContext, email: string, user: AdminUserRecord | null, reason: FailureReason): Promise<void> {
    const emailHash = await emailFingerprint(email);
    const alert = await this.d.rateLimiter.hit(`admin-login:failures:${email}`, LOGIN_LIMITS.alertAfterFailures);
    // Exactly the 10th failure in the window: `remaining` is 0 once, and later hits are over the limit.
    const isTenthFailure = alert.allowed && alert.remaining === 0;
    await this.d.tx.run(async (tx) => {
      await this.d.audit.record(tx, rc, {
        action: "auth.login.failure",
        entityType: "admin_user",
        ...(user ? { entityId: user.id } : {}),
        details: { emailHash, reason },
      });
      if (isTenthFailure) {
        await this.d.outbox.enqueue(tx, {
          type: "security.login_failures",
          payload: { emailHash, userId: user?.id ?? null, failures: LOGIN_LIMITS.alertAfterFailures.limit },
        });
      }
    });
  }
}
