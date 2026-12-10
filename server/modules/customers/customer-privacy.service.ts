import "server-only";
import { enforceRateLimit } from "@/server/adapters/rate-limit/types";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, NotFoundError, ValidationError } from "@/server/lib/errors";
import { CURRENT_MARKETING_CONSENT } from "@/shared/legal/terms-versions";
import { ACCOUNT_CHANGE_LIMIT } from "./customer-account.service";
import type { CustomerAuthDeps } from "./customer-deps";
import type { CustomerGuard } from "./customer-guard";
import type { AddressRepository, ConsentRepository, CustomerOrders, CustomerRecord } from "./ports";
import type { DeleteAccountInput } from "./schemas";

export const DELETE_BLOCKED_MESSAGE =
  "You have an order that isn't finished yet, so we can't delete your account now. Message us on WhatsApp and we'll help.";

export interface CustomerPrivacyDeps extends CustomerAuthDeps {
  readonly guard: CustomerGuard;
  readonly addresses: AddressRepository;
  readonly consents: ConsentRepository;
  readonly orders: CustomerOrders;
}

/** Account → Privacy (PDPA): download my data, marketing consent, delete my account. */
export class CustomerPrivacyService {
  constructor(private readonly d: CustomerPrivacyDeps) {}

  /** Everything we hold about the signed-in customer, as plain JSON. Only their own data. */
  async exportData(rc: RequestContext): Promise<Record<string, unknown>> {
    const customer = await this.current(rc);
    const [addresses, consents, orders] = await Promise.all([
      this.d.addresses.listForCustomer(this.d.db, customer.id),
      this.d.consents.listForCustomer(this.d.db, customer.id),
      this.d.orders.exportForCustomer(this.d.db, customer.id),
    ]);
    await this.d.tx.run((tx) => this.d.audit.record(tx, rc, { action: "customer.data_exported", entityType: "customer", entityId: customer.id }));
    return {
      exportedAt: this.d.clock.now().toISOString(),
      account: {
        fullName: customer.fullName, email: customer.email, emailVerifiedAt: customer.emailVerifiedAt?.toISOString() ?? null,
        createdAt: customer.createdAt.toISOString(), lastLoginAt: customer.lastLoginAt?.toISOString() ?? null,
        termsVersion: customer.termsVersion, termsAcceptedAt: customer.termsAcceptedAt.toISOString(), privacyVersion: customer.privacyVersion,
      },
      addresses: addresses.map(({ id: _id, customerId: _c, createdAt, ...rest }) => ({ ...rest, createdAt: createdAt.toISOString() })),
      consents: consents.map((c) => ({ ...c, grantedAt: c.grantedAt.toISOString(), withdrawnAt: c.withdrawnAt?.toISOString() ?? null })),
      orders,
    };
  }

  /** Turns the marketing email opt-in on or off, keeping the full history in `consents`. */
  async setMarketingConsent(rc: RequestContext, consent: boolean): Promise<void> {
    const customer = await this.current(rc);
    await this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      await this.d.consents.withdrawMarketing(tx, customer.id, now);
      if (consent) {
        await this.d.consents.grantMarketing(tx, { id: this.d.random.uuid(), customerId: customer.id, version: CURRENT_MARKETING_CONSENT.version, wording: CURRENT_MARKETING_CONSENT.text, now });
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
    if (await this.d.orders.hasOrdersBlockingDeletion(this.d.db, customer.id, this.d.clock.now())) {
      throw new ConflictError(DELETE_BLOCKED_MESSAGE);
    }
    const unusable = await this.d.hasher.hash(this.d.random.token(32));
    await this.d.tx.run(async (tx) => {
      const now = this.d.clock.now();
      await this.d.orders.anonymiseForCustomer(tx, customer.id, now);
      await this.d.addresses.removeAllForCustomer(tx, customer.id);
      await this.d.consents.withdrawAll(tx, customer.id, now);
      await this.d.sessions.revokeAll(tx, customer.id);
      await this.d.customers.anonymise(tx, customer.id, anonymisedFields(customer.id, unusable), now);
      await this.d.audit.record(tx, rc, { action: "customer.deleted", entityType: "customer", entityId: customer.id });
      // TODO(uploads): the uploads module consumes this and schedules the customer's photos for deletion.
      await this.d.outbox.enqueue(tx, { type: "customer.deleted", payload: { customerId: customer.id }, dedupeKey: `customer.deleted:${customer.id}` });
    });
  }

  private async current(rc: RequestContext): Promise<CustomerRecord> {
    const actor = this.d.guard.requireCustomer(rc);
    const customer = await this.d.customers.findById(this.d.db, actor.id);
    if (customer?.status !== "active") throw new NotFoundError();
    return customer;
  }
}

/** Replacement values: unique per account, not an address anyone can receive mail at. */
export function anonymisedFields(id: CustomerId, unusablePasswordHash: string): { email: string; fullName: string; passwordHash: string } {
  return { email: `deleted-${id}@deleted.invalid`, fullName: "Deleted customer", passwordHash: unusablePasswordHash };
}
