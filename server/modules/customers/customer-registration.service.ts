import "server-only";
import type { HumanVerifier } from "@/server/adapters/human-check/types";
import { enforceRateLimit } from "@/server/adapters/rate-limit/types";
import type { Tx } from "@/server/db/client";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { RateLimitedError, ValidationError } from "@/server/lib/errors";
import { maskEmail } from "@/server/lib/mask-email";
import { validatePasswordPolicy } from "@/server/modules/identity-shared";
import { CURRENT_MARKETING_CONSENT, CURRENT_PRIVACY_VERSION, CURRENT_TERMS } from "@/shared/legal/terms-versions";
import { customerEmailFingerprint, type CustomerAuthDeps } from "./customer-deps";
import { OTP_RESEND_COOLDOWN_MS } from "./domain/otp";
import { alreadyRegisteredEmail } from "@/server/modules/notifications";
import { OTP_LIMITS } from "./otp.service";
import type { PendingPurpose } from "./pending-verification";
import type { AddressRepository, ConsentRepository } from "./ports";
import type { RegisterInput } from "./schemas";

/** Prompt 03B: 5 sign-ups an hour per IP. */
export const REGISTER_LIMITS = {
  perIp: { limit: 5, windowSeconds: 60 * 60 },
} as const;

export const VERIFY_EXPIRED_MESSAGE = "Your code request has expired. Log in again to get a new code.";

export interface CustomerRegistrationDeps extends CustomerAuthDeps {
  /** The site's origin, for the log-in link in the "already registered" email. */
  readonly appUrl: string;
  readonly addresses: AddressRepository;
  readonly consents: ConsentRepository;
  readonly human: HumanVerifier;
}

export interface PendingDescription {
  readonly maskedEmail: string;
  readonly resendAvailableAt: string;
}

export interface ResendResult {
  readonly pendingTicket: string;
  readonly resendAvailableAt: string;
}

/** Sign-up, email verification and code resends. */
export class CustomerRegistrationService {
  constructor(private readonly d: CustomerRegistrationDeps) {}

  /**
   * Creates an unverified account with its default address and emails a verification code.
   * For an email that already has an account the answer is identical, and that address gets an
   * "you already have an account" email instead (no account enumeration). Public; rate limited.
   * @returns the pending-verification ticket for the browser.
   * @throws ValidationError (policy, bot check); RateLimitedError.
   */
  async register(rc: RequestContext, input: RegisterInput): Promise<{ readonly pendingTicket: string }> {
    if (this.d.human.enabled && !(await this.d.human.verify(input.turnstileToken, rc.ip))) {
      throw new ValidationError("Please complete the security check and try again.");
    }
    await enforceRateLimit(this.d.rateLimiter, `customer-register:ip:${rc.ip ?? "unknown"}`, REGISTER_LIMITS.perIp);
    validatePasswordPolicy(input.password, input.email);
    // Hash first in both branches, so both take the same time.
    const passwordHash = await this.d.hasher.hash(input.password);
    const created = await this.d.tx.run((tx) => this.createAccount(tx, rc, input, passwordHash));
    if (created) {
      await this.d.otp.issue(rc, { email: input.email, purpose: "verify_email", customerId: created });
    } else {
      await this.notifyExistingAccount(rc, input.email);
    }
    return { pendingTicket: await this.d.pending.seal({ email: input.email, purpose: "verify_email" }) };
  }

  /**
   * Confirms the email with the code and signs the customer in (new session id).
   * @throws ValidationError (field `code`) for a wrong, expired or used code, or an old ticket.
   */
  async verifyEmail(rc: RequestContext, ticket: string | undefined, code: string): Promise<{ readonly sessionToken: string }> {
    const pending = await this.d.pending.open(ticket, "verify_email");
    if (!pending) throw new ValidationError(VERIFY_EXPIRED_MESSAGE, { code: [VERIFY_EXPIRED_MESSAGE] });
    const otp = await this.d.otp.check(rc, { email: pending.email, purpose: "verify_email", code });
    const customer = await this.d.customers.findByEmail(this.d.db, pending.email);
    if (customer?.status !== "active") throw new ValidationError(VERIFY_EXPIRED_MESSAGE, { code: [VERIFY_EXPIRED_MESSAGE] });
    const sessionToken = await this.d.tx.run(async (tx) => {
      await this.d.otp.consume(tx, otp);
      const now = this.d.clock.now();
      await this.d.customers.markEmailVerified(tx, customer.id, now);
      await this.d.customers.recordLogin(tx, customer.id, now);
      await this.d.audit.record(tx, rc, { action: "customer.email_verified", entityType: "customer", entityId: customer.id });
      return this.d.sessions.create(tx, rc, customer.id);
    });
    return { sessionToken };
  }

  /**
   * Sends a new code for the pending email. The 60 s cooldown counts from the time in the
   * ticket, so it behaves the same whether or not an account exists (no enumeration).
   * @returns a fresh ticket (the cooldown restarts from now) and when the next resend unlocks.
   * @throws RateLimitedError within 60 s of the last code (the UI shows a countdown).
   */
  async resendCode(rc: RequestContext, ticket: string | undefined, purpose: PendingPurpose): Promise<ResendResult> {
    const pending = await this.d.pending.open(ticket, purpose);
    if (!pending) throw new ValidationError(VERIFY_EXPIRED_MESSAGE);
    const wait = pending.sentAt.getTime() + OTP_RESEND_COOLDOWN_MS - this.d.clock.now().getTime();
    if (wait > 0) throw new RateLimitedError(Math.ceil(wait / 1000));
    const customer = await this.d.customers.findByEmail(this.d.db, pending.email);
    const wanted = customer?.status === "active" && (purpose === "reset_password" || customer.emailVerifiedAt === null);
    if (customer && wanted) await this.d.otp.issueQuietly(rc, { email: pending.email, purpose, customerId: customer.id });
    const pendingTicket = await this.d.pending.seal({ email: pending.email, purpose });
    return { pendingTicket, resendAvailableAt: new Date(this.d.clock.now().getTime() + OTP_RESEND_COOLDOWN_MS).toISOString() };
  }

  /**
   * What the code screen shows: the masked address the code went to and when "Send a new code"
   * unlocks. Public (the ticket holder typed that email); null when the ticket is missing or old.
   */
  async describePending(ticket: string | undefined, purpose: PendingPurpose): Promise<PendingDescription | null> {
    const pending = await this.d.pending.open(ticket, purpose);
    if (!pending) return null;
    return {
      maskedEmail: maskEmail(pending.email),
      resendAvailableAt: new Date(pending.sentAt.getTime() + OTP_RESEND_COOLDOWN_MS).toISOString(),
    };
  }

  /** @returns the new customer's id, or null when the email is already registered. */
  private async createAccount(tx: Tx, rc: RequestContext, input: RegisterInput, passwordHash: string): Promise<CustomerId | null> {
    const id = this.d.random.uuid() as CustomerId;
    const now = this.d.clock.now();
    const marketingVersion = input.marketing ? CURRENT_MARKETING_CONSENT.version : null;
    const inserted = await this.d.customers.insert(tx, {
      id, email: input.email, fullName: input.fullName, passwordHash, termsVersion: CURRENT_TERMS.version,
      privacyVersion: CURRENT_PRIVACY_VERSION, marketingConsentVersion: marketingVersion, now,
    });
    if (!inserted) return null;
    await this.d.addresses.insert(tx, {
      id: this.d.random.uuid(), customerId: id, label: "Home", recipientName: input.fullName, line1: input.line1,
      line2: input.line2, city: input.city, district: input.district, postalCode: input.postalCode, isDefault: true, now,
    });
    if (input.marketing) {
      await this.d.consents.grantMarketing(tx, { id: this.d.random.uuid(), customerId: id, version: CURRENT_MARKETING_CONSENT.version, wording: CURRENT_MARKETING_CONSENT.text, now });
    }
    await this.d.audit.record(tx, rc, {
      action: "customer.registered", entityType: "customer", entityId: id,
      details: { termsVersion: CURRENT_TERMS.version, privacyVersion: CURRENT_PRIVACY_VERSION, marketing: input.marketing },
    });
    return id;
  }

  private async notifyExistingAccount(rc: RequestContext, email: string): Promise<void> {
    const emailHash = await customerEmailFingerprint(email);
    await this.d.tx.run((tx) => this.d.audit.record(tx, rc, { action: "customer.register.duplicate", entityType: "customer", details: { emailHash } }));
    const allowed = await this.d.rateLimiter.hit(`otp-send:email:${email}`, OTP_LIMITS.sendPerEmail);
    if (allowed.allowed) await this.d.email.send({ to: email, ...alreadyRegisteredEmail(this.d.appUrl) });
  }
}
