import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import { enforceRateLimit, type RateLimiter } from "@/server/adapters/rate-limit/types";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { Token } from "@/server/domain/token";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ConflictError, GoneError, NotFoundError } from "@/server/lib/errors";
import type { Outbox } from "@/server/lib/outbox/outbox";
import type { SecretBox } from "@/server/lib/secret-box";
import { validatePasswordPolicy, type PasswordHasher } from "@/server/modules/identity-shared";
import type { AdminGuard } from "./admin-guard";
import { emailFingerprint } from "./admin-login.service";
import type { AdminTokenPurpose, AdminTokenRepository, AdminUserRecord, AdminUserRepository } from "./ports";
import type { AcceptInviteInput, InviteInput, LoginNext, ResetPasswordInput } from "./schemas";
import type { AdminSessionManager, SessionToken } from "./session-manager";

const HOUR = 3_600_000;
export const INVITE_TTL_MS = 48 * HOUR;
export const RESET_TTL_MS = 30 * 60_000;
export const RESET_REQUEST_LIMITS = {
  perIp: { limit: 10, windowSeconds: 60 * 60 },
  perEmail: { limit: 3, windowSeconds: 60 * 60 },
} as const;

/** Outbox payloads carry the raw link token encrypted, bound to the message type and user. */
export function outboxTokenContext(type: string, userId: string): string {
  return `outbox:${type}:${userId}`;
}

export interface StaffOnboardingDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly secretBox: SecretBox;
  readonly hasher: PasswordHasher;
  readonly guard: AdminGuard;
  readonly users: AdminUserRepository;
  readonly tokens: AdminTokenRepository;
  readonly sessions: AdminSessionManager;
}

/** Invites, invite acceptance and password resets for staff. */
export class StaffOnboardingService {
  constructor(private readonly d: StaffOnboardingDeps) {}

  /**
   * Owner only. Creates an invited staff member and queues the invite email (link valid 48 h).
   * @throws ForbiddenError for designers; ConflictError if the email is already staff.
   */
  async inviteUser(rc: RequestContext, input: InviteInput): Promise<{ readonly userId: AdminUserId }> {
    await this.d.guard.requireRole(rc, "owner");
    const userId = this.d.random.uuid() as AdminUserId;
    await this.d.tx.run(async (tx) => {
      if (await this.d.users.findByEmail(tx, input.email)) throw new ConflictError("This email already belongs to a staff member.");
      await this.d.users.insertInvited(tx, { id: userId, ...input, now: this.d.clock.now() });
      await this.issueLink(tx, userId, "invite", "admin.invite");
      await this.d.audit.record(tx, rc, { action: "auth.invite.created", entityType: "admin_user", entityId: userId, details: { role: input.role } });
    });
    return { userId };
  }

  /**
   * Public, token-protected. Sets the invited person's password and starts a password-only
   * session; 2FA setup comes next.
   * @throws NotFoundError (unknown link), GoneError (expired or used), ValidationError (weak password).
   */
  async acceptInvite(rc: RequestContext, input: AcceptInviteInput): Promise<{ readonly sessionToken: SessionToken; readonly next: LoginNext }> {
    const sessionToken = await this.d.tx.run(async (tx) => {
      const user = await this.useToken(tx, input.token, "invite");
      if (user.status !== "invited") throw new GoneError();
      validatePasswordPolicy(input.password, user.email);
      await this.d.users.setPassword(tx, user.id, await this.d.hasher.hash(input.password), this.d.clock.now());
      await this.d.audit.record(tx, rc, { action: "auth.invite.accepted", entityType: "admin_user", entityId: user.id });
      return this.d.sessions.create(tx, rc, user.id, false);
    });
    return { sessionToken, next: "enrol_totp" };
  }

  /**
   * Public. Always succeeds the same way; only an active staff account gets an email
   * (link valid 30 min). Rate limited per IP and per email.
   */
  async requestPasswordReset(rc: RequestContext, email: string): Promise<void> {
    await enforceRateLimit(this.d.rateLimiter, `admin-reset:ip:${rc.ip ?? "unknown"}`, RESET_REQUEST_LIMITS.perIp);
    await enforceRateLimit(this.d.rateLimiter, `admin-reset:email:${email}`, RESET_REQUEST_LIMITS.perEmail);
    const user = await this.d.users.findByEmail(this.d.db, email);
    const emailHash = await emailFingerprint(email);
    await this.d.tx.run(async (tx) => {
      const sent = user?.status === "active";
      if (sent) await this.issueLink(tx, user.id, "reset", "admin.password_reset");
      await this.d.audit.record(tx, rc, {
        action: "auth.password.reset_requested",
        entityType: "admin_user",
        ...(user ? { entityId: user.id } : {}),
        details: { emailHash, sent },
      });
    });
  }

  /**
   * Public, token-protected. Sets a new password and signs the person out everywhere.
   * @throws NotFoundError, GoneError or ValidationError as for `acceptInvite`.
   */
  async resetPassword(rc: RequestContext, input: ResetPasswordInput): Promise<void> {
    await this.d.tx.run(async (tx) => {
      const user = await this.useToken(tx, input.token, "reset");
      if (user.status !== "active") throw new GoneError();
      validatePasswordPolicy(input.password, user.email);
      await this.d.users.setPassword(tx, user.id, await this.d.hasher.hash(input.password), this.d.clock.now());
      await this.d.sessions.revokeAllForUser(tx, user.id);
      await this.d.audit.record(tx, rc, { action: "auth.password.reset", entityType: "admin_user", entityId: user.id });
    });
  }

  /**
   * First-run only (the `admin:create-owner` script): invites the first owner and returns the
   * raw invite token for the operator to open.
   * @throws ConflictError when any owner already exists.
   */
  async bootstrapOwner(rc: RequestContext, input: Omit<InviteInput, "role">): Promise<{ readonly inviteToken: string }> {
    return this.d.tx.run(async (tx) => {
      if ((await this.d.users.countOwners(tx)) > 0) throw new ConflictError("An owner already exists. Invite staff from the admin panel.");
      const userId = this.d.random.uuid() as AdminUserId;
      await this.d.users.insertInvited(tx, { id: userId, ...input, role: "owner", now: this.d.clock.now() });
      const token = await this.issueToken(tx, userId, "invite");
      await this.d.audit.record(tx, rc, { action: "auth.invite.created", entityType: "admin_user", entityId: userId, details: { role: "owner", bootstrap: true } });
      return { inviteToken: token.value };
    });
  }

  private async issueToken(tx: Tx, userId: AdminUserId, purpose: AdminTokenPurpose): Promise<Token> {
    const token = Token.generate(this.d.random);
    const now = this.d.clock.now();
    const ttl = purpose === "invite" ? INVITE_TTL_MS : RESET_TTL_MS;
    await this.d.tokens.issue(tx, {
      id: this.d.random.uuid(), userId, purpose, tokenHash: await token.hash(), now, expiresAt: new Date(now.getTime() + ttl),
    });
    return token;
  }

  /** Issues a token and queues the email that carries it (encrypted in the outbox row). */
  private async issueLink(tx: Tx, userId: AdminUserId, purpose: AdminTokenPurpose, type: string): Promise<void> {
    const token = await this.issueToken(tx, userId, purpose);
    const tokenEnc = await this.d.secretBox.encrypt(token.value, outboxTokenContext(type, userId));
    await this.d.outbox.enqueue(tx, { type, payload: { userId, tokenEnc } });
  }

  /** Locks and spends a link token. Unknown → 404; used or expired → 410. */
  private async useToken(tx: Tx, raw: string, purpose: AdminTokenPurpose): Promise<AdminUserRecord> {
    const record = await this.d.tokens.findForUpdate(tx, await Token.parse(raw).hash(), purpose);
    if (!record) throw new NotFoundError("This link isn't valid.");
    if (record.usedAt !== null || record.expiresAt.getTime() <= this.d.clock.now().getTime()) throw new GoneError();
    const user = await this.d.users.findById(tx, record.userId);
    if (!user) throw new NotFoundError("This link isn't valid.");
    await this.d.tokens.markUsed(tx, record.id, this.d.clock.now());
    return user;
  }
}
