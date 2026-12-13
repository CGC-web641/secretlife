import "server-only";
import { outboxTokenContext } from "@/server/lib/outbox/outbox";
import { enforceRateLimit } from "@/server/adapters/rate-limit/types";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, NotFoundError, ValidationError } from "@/server/lib/errors";
import type { SecretBox } from "@/server/lib/secret-box";
import { passwordPolicyProblems } from "@/server/modules/identity-shared";
import type { CustomerAuthDeps } from "./customer-deps";
import type { CustomerGuard } from "./customer-guard";
import { OTP_EXPIRED_MESSAGE } from "./otp.service";
import type { CustomerRecord } from "./ports";
import type { ChangePasswordInput, ConfirmEmailChangeInput, CustomerProfileDto, EmailChangeInput } from "./schemas";

/** Password-protected account changes: 5 tries an hour per customer. */
export const ACCOUNT_CHANGE_LIMIT = { limit: 5, windowSeconds: 60 * 60 } as const;
const WRONG_PASSWORD = "That password isn't right.";

/** Context for the old address in an `account.email_changed` outbox message. */
export function emailChangedContext(customerId: string): string {
  return outboxTokenContext("account.email_changed", customerId);
}

export interface CustomerAccountDeps extends CustomerAuthDeps {
  readonly guard: CustomerGuard;
  readonly secretBox: SecretBox;
}

/** Account → Profile and Security: name, email and password changes. Customers only. */
export class CustomerAccountService {
  constructor(private readonly d: CustomerAccountDeps) {}

  /** The signed-in customer's profile. */
  async getProfile(rc: RequestContext): Promise<CustomerProfileDto> {
    const customer = await this.current(rc);
    return {
      id: customer.id, fullName: customer.fullName, email: customer.email, verified: customer.emailVerifiedAt !== null,
      marketingConsent: customer.marketingConsentAt !== null, memberSince: customer.createdAt.toISOString(),
    };
  }

  /** Changes the display name. Past orders keep the name they were placed with. */
  async updateName(rc: RequestContext, fullName: string): Promise<void> {
    const customer = await this.current(rc);
    await this.d.tx.run(async (tx) => {
      await this.d.customers.setName(tx, customer.id, fullName, this.d.clock.now());
      await this.d.audit.record(tx, rc, { action: "customer.profile.updated", entityType: "customer", entityId: customer.id, details: { fields: ["fullName"] } });
    });
  }

  /**
   * Step 1 of an email change: checks the password and emails a code to the new address. If the
   * new address already has an account, nothing is sent but the answer is the same.
   * @throws ValidationError (wrong password, same email); RateLimitedError.
   */
  async requestEmailChange(rc: RequestContext, input: EmailChangeInput): Promise<void> {
    const customer = await this.withPassword(rc, input.password, "password");
    if (input.newEmail === customer.email) throw new ValidationError(undefined, { newEmail: ["That's already your email address."] });
    const taken = await this.d.customers.findByEmail(this.d.db, input.newEmail);
    if (taken) return;
    await this.d.otp.issue(rc, { email: input.newEmail, purpose: "change_email", customerId: customer.id });
  }

  /**
   * Step 2: confirms the code sent to the new address, switches the email, signs out every other
   * device and queues a notice to the old address.
   * @returns a new session token for this browser.
   * @throws ValidationError (code); ConflictError when the address was taken meanwhile.
   */
  async confirmEmailChange(rc: RequestContext, input: ConfirmEmailChangeInput): Promise<{ readonly sessionToken: string }> {
    const customer = await this.current(rc);
    const otp = await this.d.otp.check(rc, { email: input.newEmail, purpose: "change_email", code: input.code });
    if (otp.customerId !== customer.id) throw new ValidationError(OTP_EXPIRED_MESSAGE, { code: [OTP_EXPIRED_MESSAGE] });
    const previousEmailEnc = await this.d.secretBox.encrypt(customer.email, emailChangedContext(customer.id));
    const sessionToken = await this.d.tx.run(async (tx) => {
      await this.d.otp.consume(tx, otp);
      if (!(await this.d.customers.setEmail(tx, customer.id, input.newEmail, this.d.clock.now()))) {
        throw new ConflictError("That email address is already used by another account.");
      }
      await this.d.audit.record(tx, rc, { action: "customer.email_changed", entityType: "customer", entityId: customer.id });
      await this.d.outbox.enqueue(tx, { type: "account.email_changed", payload: { customerId: customer.id, previousEmailEnc } });
      return this.d.sessions.replaceAll(tx, rc, customer.id);
    });
    return { sessionToken };
  }

  /**
   * Changes the password (current one required), signs out every other device and queues a
   * notice. @returns a new session token for this browser.
   * @throws ValidationError (wrong current password, weak new one); RateLimitedError.
   */
  async changePassword(rc: RequestContext, input: ChangePasswordInput): Promise<{ readonly sessionToken: string }> {
    const customer = await this.withPassword(rc, input.currentPassword, "currentPassword");
    const problems = passwordPolicyProblems(input.newPassword, customer.email);
    if (problems.length > 0) throw new ValidationError("Choose a stronger password.", { newPassword: problems });
    const passwordHash = await this.d.hasher.hash(input.newPassword);
    const sessionToken = await this.d.tx.run(async (tx) => {
      await this.d.customers.setPassword(tx, customer.id, passwordHash, this.d.clock.now());
      await this.d.audit.record(tx, rc, { action: "customer.password.changed", entityType: "customer", entityId: customer.id });
      await this.d.outbox.enqueue(tx, { type: "account.password_changed", payload: { customerId: customer.id } });
      return this.d.sessions.replaceAll(tx, rc, customer.id);
    });
    return { sessionToken };
  }

  private async current(rc: RequestContext): Promise<CustomerRecord> {
    const actor = this.d.guard.requireCustomer(rc);
    return this.load(actor.id);
  }

  private async load(id: CustomerId): Promise<CustomerRecord> {
    const customer = await this.d.customers.findById(this.d.db, id);
    if (customer?.status !== "active") throw new NotFoundError();
    return customer;
  }

  /** The signed-in customer, after checking their password (rate limited per customer). */
  private async withPassword(rc: RequestContext, password: string, field: string): Promise<CustomerRecord> {
    const customer = await this.current(rc);
    await enforceRateLimit(this.d.rateLimiter, `customer-account-change:${customer.id}`, ACCOUNT_CHANGE_LIMIT);
    if (!(await this.d.hasher.verify(customer.passwordHash, password))) {
      throw new ValidationError(WRONG_PASSWORD, { [field]: [WRONG_PASSWORD] });
    }
    return customer;
  }
}
