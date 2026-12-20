import "server-only";
import { enforceRateLimit } from "@/server/adapters/rate-limit/types";
import type { RequestContext } from "@/server/domain/request-context";
import { NotFoundError, ValidationError } from "@/server/lib/errors";
import { CURRENT_MARKETING_CONSENT } from "@/shared/legal/terms-versions";
import { ACCOUNT_CHANGE_LIMIT } from "./customer-account.service";
import { eraseCustomer, exportCustomerData, type CustomerDataDeps } from "./customer-data";
import type { CustomerGuard } from "./customer-guard";
import type { CustomerRecord } from "./ports";
import type { DeleteAccountInput } from "./schemas";

export { DELETE_BLOCKED_MESSAGE } from "./customer-data";

export interface CustomerPrivacyDeps extends CustomerDataDeps {
  readonly guard: CustomerGuard;
}

/** Account → Privacy (PDPA): download my data, marketing consent, delete my account. */
export class CustomerPrivacyService {
  constructor(private readonly d: CustomerPrivacyDeps) {}

  /** Everything we hold about the signed-in customer, as plain JSON. Only their own data. */
  async exportData(rc: RequestContext): Promise<Record<string, unknown>> {
    const customer = await this.current(rc);
    const data = await exportCustomerData(this.d, customer);
    await this.d.tx.run((tx) => this.d.audit.record(tx, rc, { action: "customer.data_exported", entityType: "customer", entityId: customer.id }));
    return data;
  }

  /** Turns the marketing email opt-in on or off, keeping the full history in `consents`. Off stops the newsletter to the same address too. */
  async setMarketingConsent(rc: RequestContext, consent: boolean): Promise<void> {
    const customer = await this.current(rc);
    await this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      await this.d.consents.withdrawMarketing(tx, customer.id, now);
      if (consent) {
        await this.d.consents.grantMarketing(tx, { id: this.d.random.uuid(), customerId: customer.id, version: CURRENT_MARKETING_CONSENT.version, wording: CURRENT_MARKETING_CONSENT.text, now });
      } else {
        await this.d.newsletter.stopFor(tx, customer.email);
      }
      await this.d.customers.setMarketingConsent(tx, customer.id, consent ? CURRENT_MARKETING_CONSENT.version : null, now);
      const action = consent ? "customer.consent.marketing_granted" : "customer.consent.marketing_withdrawn";
      await this.d.audit.record(tx, rc, { action, entityType: "customer", entityId: customer.id, details: { version: CURRENT_MARKETING_CONSENT.version } });
    });
  }

  /**
   * Deletes the account (password and typed confirmation required): anonymises the account and
   * its orders (totals are kept for accounting), deletes addresses and sessions, withdraws
   * consents and queues the photo clean-up for the uploads module.
   * @throws ConflictError while an order is unfinished; ValidationError for a wrong password.
   */
  async deleteAccount(rc: RequestContext, input: DeleteAccountInput): Promise<void> {
    const customer = await this.current(rc);
    await enforceRateLimit(this.d.rateLimiter, `customer-account-change:${customer.id}`, ACCOUNT_CHANGE_LIMIT);
    if (!(await this.d.hasher.verify(customer.passwordHash, input.password))) {
      throw new ValidationError("That password isn't right.", { password: ["That password isn't right."] });
    }
    await eraseCustomer(this.d, rc, customer, "customer.deleted");
  }

  private async current(rc: RequestContext): Promise<CustomerRecord> {
    const actor = this.d.guard.requireCustomer(rc);
    const customer = await this.d.customers.findById(this.d.db, actor.id);
    if (customer?.status !== "active") throw new NotFoundError();
    return customer;
  }
}

export { anonymisedFields } from "./customer-data";
