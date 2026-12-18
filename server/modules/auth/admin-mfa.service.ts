import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditEntry, AuditLog } from "@/server/lib/audit/audit-log";
import { ConflictError, UnauthorizedError } from "@/server/lib/errors";
import type { SecretBox } from "@/server/lib/secret-box";
import { generateRecoveryCodes, hashRecoveryCode } from "./domain/recovery-codes";
import { PARTIAL_SESSION_ABSOLUTE_MS } from "./domain/session-policy";
import { generateTotpSecret, otpauthUri, verifyTotp } from "./domain/totp";
import type { AdminUserRepository, RecoveryCodeRepository } from "./ports";
import type { LoginNext } from "./schemas";
import type { AdminSessionManager, LiveSession, SessionToken } from "./session-manager";

export const MFA_ATTEMPTS = { limit: 5, windowSeconds: PARTIAL_SESSION_ABSOLUTE_MS / 1000 } as const;
const WRONG_CODE = "That code didn't work. Check your authenticator app and try again.";
const SIGN_IN_AGAIN = "Please sign in again.";

export function totpContext(userId: string): string {
  return `totp:${userId}`;
}

export interface AdminMfaDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly audit: AuditLog;
  readonly secretBox: SecretBox;
  readonly users: AdminUserRepository;
  readonly recoveryCodes: RecoveryCodeRepository;
  readonly sessions: AdminSessionManager;
}

/**
 * Second login step and 2FA enrolment. Every method takes the password-only session cookie;
 * success rotates it into a full (MFA-verified) session. Five wrong codes end the session.
 */
export class AdminMfaService {
  constructor(private readonly d: AdminMfaDeps) {}

  /**
   * Which second step a password-only session is on, for the 2FA pages; null when there is no
   * such session (signed out, expired, or already fully signed in).
   */
  async pendingStep(raw: string | undefined): Promise<LoginNext | null> {
    if (!raw) return null;
    const live = await this.d.sessions.read(this.d.db, raw);
    if (!live || live.session.mfaVerified) return null;
    return live.user.totpEnabled ? "totp" : "enrol_totp";
  }

  /**
   * Accepts a 6-digit authenticator code (current step ± 1, never the same step twice).
   * @throws UnauthorizedError for a missing session or a wrong code (the 5th revokes the session).
   */
  async verifyTotp(rc: RequestContext, raw: string | undefined, code: string): Promise<SessionToken> {
    const live = await this.pending(raw, true);
    const secret = await this.d.secretBox.decrypt(live.user.totpSecretEnc ?? "", totpContext(live.user.id));
    const step = verifyTotp({ secretBase32: secret, code, now: this.d.clock.now(), lastUsedStep: live.user.totpLastStep });
    if (step === null) return this.wrongCode(rc, live, "auth.mfa.failure");
    return this.d.tx.run(async (tx) => {
      if (!(await this.d.users.advanceTotpStep(tx, live.user.id, step, this.d.clock.now()))) {
        throw new UnauthorizedError(WRONG_CODE);
      }
      return this.complete(tx, rc, live, { action: "auth.mfa.success" });
    });
  }

  /**
   * Accepts one of the ten recovery codes instead of a TOTP code. Each works once.
   * @throws UnauthorizedError as for `verifyTotp`.
   */
  async verifyRecoveryCode(rc: RequestContext, raw: string | undefined, code: string): Promise<SessionToken> {
    const live = await this.pending(raw, true);
    const codeHash = await hashRecoveryCode(code);
    const result = await this.d.tx.run(async (tx) => {
      if (!(await this.d.recoveryCodes.consume(tx, live.user.id, codeHash, this.d.clock.now()))) return null;
      return this.complete(tx, rc, live, { action: "auth.recovery_code.used" });
    });
    return result ?? this.wrongCode(rc, live, "auth.mfa.failure");
  }

  /**
   * Starts (or resumes) 2FA setup for a staff member without 2FA. Reuses an unconfirmed secret,
   * so reloading the page shows the same QR code.
   * @throws UnauthorizedError without a password-only session; ConflictError if 2FA is already on.
   */
  async beginTotpEnrolment(raw: string | undefined): Promise<{ readonly otpauthUri: string; readonly secretForManualEntry: string }> {
    const live = await this.pending(raw, false);
    const { user } = live;
    const context = totpContext(user.id);
    let secret = user.totpSecretEnc === null ? null : await this.d.secretBox.decrypt(user.totpSecretEnc, context);
    if (secret === null) {
      secret = generateTotpSecret(this.d.random);
      const sealed = await this.d.secretBox.encrypt(secret, context);
      await this.d.tx.run((tx) => this.d.users.setPendingTotpSecret(tx, user.id, sealed, this.d.clock.now()));
    }
    return { otpauthUri: otpauthUri(user.email, secret), secretForManualEntry: secret };
  }

  /**
   * Confirms setup with a code from the app, turns 2FA on and issues ten recovery codes
   * (returned once, stored hashed).
   */
  async confirmTotpEnrolment(
    rc: RequestContext,
    raw: string | undefined,
    code: string,
  ): Promise<{ readonly sessionToken: SessionToken; readonly recoveryCodes: readonly string[] }> {
    const live = await this.pending(raw, false);
    if (live.user.totpSecretEnc === null) throw new ConflictError("Start the 2FA setup again.");
    const secret = await this.d.secretBox.decrypt(live.user.totpSecretEnc, totpContext(live.user.id));
    const step = verifyTotp({ secretBase32: secret, code, now: this.d.clock.now(), lastUsedStep: null });
    if (step === null) return this.wrongCode(rc, live, "auth.mfa.failure");
    const recoveryCodes = generateRecoveryCodes(this.d.random);
    const hashes = await Promise.all(recoveryCodes.map(hashRecoveryCode));
    const sessionToken = await this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      await this.d.users.enableTotp(tx, live.user.id, step, now);
      await this.d.recoveryCodes.replaceAll(tx, live.user.id, hashes, now);
      return this.complete(tx, rc, live, { action: "auth.mfa.enrolled", details: { recoveryCodes: hashes.length } });
    });
    return { sessionToken, recoveryCodes };
  }

  /** The password-only session for this cookie; `enrolled` says whether 2FA must already be on. */
  private async pending(raw: string | undefined, enrolled: boolean): Promise<LiveSession> {
    const live = await this.d.sessions.read(this.d.db, raw);
    if (!live || live.session.mfaVerified) throw new UnauthorizedError(SIGN_IN_AGAIN);
    if (live.user.totpEnabled !== enrolled) {
      if (enrolled) throw new UnauthorizedError(SIGN_IN_AGAIN);
      throw new ConflictError("Two-step verification is already set up.");
    }
    return live;
  }

  /** MFA passed: rotate to a full session, note the login and audit `event`. */
  private async complete(tx: Tx, rc: RequestContext, live: LiveSession, event: Pick<AuditEntry, "action" | "details">): Promise<SessionToken> {
    const token = await this.d.sessions.rotate(tx, rc, live.session, true);
    await this.d.users.recordLogin(tx, live.user.id, this.d.clock.now());
    await this.d.audit.record(tx, rc, { ...event, entityType: "admin_user", entityId: live.user.id });
    return token;
  }

  /** Counts a wrong code; the 5th ends the session so the attacker must start over. */
  private async wrongCode(rc: RequestContext, live: LiveSession, action: string): Promise<never> {
    const attempts = await this.d.rateLimiter.hit(`admin-mfa:${live.session.id}`, MFA_ATTEMPTS);
    const exhausted = !attempts.allowed || attempts.remaining === 0;
    await this.d.tx.run(async (tx) => {
      if (exhausted) await this.d.sessions.revoke(tx, live.session);
      await this.d.audit.record(tx, rc, { action, entityType: "admin_user", entityId: live.user.id, details: { sessionRevoked: exhausted } });
    });
    throw new UnauthorizedError(exhausted ? "Too many wrong codes. Please sign in again." : WRONG_CODE);
  }
}
