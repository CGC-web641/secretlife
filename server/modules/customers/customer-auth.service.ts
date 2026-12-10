import "server-only";
import { enforceRateLimit } from "@/server/adapters/rate-limit/types";
import type { RequestContext } from "@/server/domain/request-context";
import { UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { validatePasswordPolicy } from "@/server/modules/identity-shared";
import { customerEmailFingerprint, type CustomerAuthDeps } from "./customer-deps";
import type { CustomerRecord } from "./ports";
import type { LoginInput, ResetPasswordInput } from "./schemas";

/** One message for every login failure, so it never reveals whether an email has an account. */
export const CUSTOMER_LOGIN_FAILED_MESSAGE = "That email and password don't match an account.";
export const RESET_EXPIRED_MESSAGE = "Your reset request has expired. Ask for a new code.";

/** Prompt 03B: 5 per email+IP in 15 minutes, 30 per IP an hour (never a permanent lock). */
export const CUSTOMER_LOGIN_LIMITS = {
  perAccountAndIp: { limit: 5, windowSeconds: 15 * 60 },
  perIp: { limit: 30, windowSeconds: 60 * 60 },
  resetPerIp: { limit: 10, windowSeconds: 60 * 60 },
} as const;

type FailureReason = "unknown_email" | "wrong_password" | "inactive";

/** What the login screen does next. */
export type CustomerLoginResult =
  | { readonly next: "session"; readonly sessionToken: string }
  | { readonly next: "verify"; readonly pendingTicket: string };

/** Login, logout and password reset for customers. */
export class CustomerAuthService {
  constructor(private readonly d: CustomerAuthDeps) {}

  /**
   * Checks email and password. A verified account gets a new session; an unverified one gets a
   * fresh code and goes to the verify screen. Public; rate limited per email+IP and per IP.
   * @throws UnauthorizedError (same message for every failure); RateLimitedError (429).
   */
  async login(rc: RequestContext, input: LoginInput): Promise<CustomerLoginResult> {
    const ip = rc.ip ?? "unknown";
    await enforceRateLimit(this.d.rateLimiter, `customer-login:ip:${ip}`, CUSTOMER_LOGIN_LIMITS.perIp);
    await enforceRateLimit(this.d.rateLimiter, `customer-login:account:${input.email}|${ip}`, CUSTOMER_LOGIN_LIMITS.perAccountAndIp);

    const customer = await this.d.customers.findByEmail(this.d.db, input.email);
    const reason = await this.check(customer, input.password);
    if (reason !== null || customer === null) {
      await this.recordFailure(rc, input.email, customer, reason ?? "unknown_email");
      throw new UnauthorizedError(CUSTOMER_LOGIN_FAILED_MESSAGE);
    }
    if (customer.emailVerifiedAt === null) {
      await this.d.otp.issueQuietly(rc, { email: customer.email, purpose: "verify_email", customerId: customer.id });
      return { next: "verify", pendingTicket: await this.d.pending.seal({ email: customer.email, purpose: "verify_email" }) };
    }
    const sessionToken = await this.d.tx.run(async (tx) => {
      await this.d.customers.recordLogin(tx, customer.id, this.d.clock.now());
      await this.d.audit.record(tx, rc, { action: "customer.login.success", entityType: "customer", entityId: customer.id });
      return this.d.sessions.create(tx, rc, customer.id);
    });
    return { next: "session", sessionToken };
  }

  /** Ends the session behind this cookie. Public and idempotent. */
  async logout(rc: RequestContext, raw: string | undefined): Promise<void> {
    const live = await this.d.sessions.read(this.d.db, raw);
    if (!live) return;
    await this.d.tx.run(async (tx) => {
      await this.d.sessions.revoke(tx, live.session);
      await this.d.audit.record(tx, rc, { action: "customer.logout", entityType: "customer", entityId: live.customer.id, details: { scope: "this_session" } });
    });
  }

  /**
   * "Forgot password": emails a reset code when the email has an active account. The answer is
   * the same either way. Public; rate limited per IP.
   * @returns the pending ticket for the reset screen.
   */
  async requestPasswordReset(rc: RequestContext, email: string): Promise<{ readonly pendingTicket: string }> {
    await enforceRateLimit(this.d.rateLimiter, `customer-reset:ip:${rc.ip ?? "unknown"}`, CUSTOMER_LOGIN_LIMITS.resetPerIp);
    const customer = await this.d.customers.findByEmail(this.d.db, email);
    const emailHash = await customerEmailFingerprint(email);
    await this.d.tx.run((tx) =>
      this.d.audit.record(tx, rc, {
        action: "customer.password.reset_requested", entityType: "customer",
        ...(customer ? { entityId: customer.id } : {}), details: { emailHash, known: customer?.status === "active" },
      }),
    );
    if (customer?.status === "active") {
      await this.d.otp.issueQuietly(rc, { email, purpose: "reset_password", customerId: customer.id });
    }
    return { pendingTicket: await this.d.pending.seal({ email, purpose: "reset_password" }) };
  }

  /**
   * Sets a new password with the emailed code, signs out every device and signs this browser in.
   * The code also proves the email, so an unverified account becomes verified.
   * @throws ValidationError for a wrong or expired code or a weak password.
   */
  async resetPassword(rc: RequestContext, ticket: string | undefined, input: ResetPasswordInput): Promise<{ readonly sessionToken: string }> {
    const pending = await this.d.pending.open(ticket, "reset_password");
    if (!pending) throw new ValidationError(RESET_EXPIRED_MESSAGE, { code: [RESET_EXPIRED_MESSAGE] });
    validatePasswordPolicy(input.password, pending.email);
    const otp = await this.d.otp.check(rc, { email: pending.email, purpose: "reset_password", code: input.code });
    const customer = await this.d.customers.findByEmail(this.d.db, pending.email);
    if (customer?.status !== "active") throw new ValidationError(RESET_EXPIRED_MESSAGE, { code: [RESET_EXPIRED_MESSAGE] });
    const passwordHash = await this.d.hasher.hash(input.password);
    const sessionToken = await this.d.tx.run(async (tx) => {
      await this.d.otp.consume(tx, otp);
      const now = this.d.clock.now();
      await this.d.customers.setPassword(tx, customer.id, passwordHash, now);
      await this.d.customers.markEmailVerified(tx, customer.id, now);
      await this.d.customers.recordLogin(tx, customer.id, now);
      await this.d.audit.record(tx, rc, { action: "customer.password.reset", entityType: "customer", entityId: customer.id });
      await this.d.outbox.enqueue(tx, { type: "customer.password_changed", payload: { customerId: customer.id } });
      return this.d.sessions.replaceAll(tx, rc, customer.id);
    });
    return { sessionToken };
  }

  /** Same work (one argon2id verify) whether or not the account exists. */
  private async check(customer: CustomerRecord | null, password: string): Promise<FailureReason | null> {
    if (customer === null) {
      await this.d.hasher.verifyDummy(password);
      return "unknown_email";
    }
    if (!(await this.d.hasher.verify(customer.passwordHash, password))) return "wrong_password";
    return customer.status === "active" ? null : "inactive";
  }

  private async recordFailure(rc: RequestContext, email: string, customer: CustomerRecord | null, reason: FailureReason): Promise<void> {
    const emailHash = await customerEmailFingerprint(email);
    await this.d.tx.run(async (tx) => {
      if (customer && reason === "wrong_password") await this.d.customers.recordFailedLogin(tx, customer.id, this.d.clock.now());
      await this.d.audit.record(tx, rc, {
        action: "customer.login.failure", entityType: "customer",
        ...(customer ? { entityId: customer.id } : {}), details: { emailHash, reason },
      });
    });
  }
}
