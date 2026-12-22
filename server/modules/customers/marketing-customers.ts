import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import type { MarketingCustomers } from "@/server/modules/marketing";
import type { ConsentRepository, CustomerRepository } from "./ports";

/** The marketing module's `MarketingCustomers` port: accounts that opted in, and opting them out. */
export class MarketingCustomerReader implements MarketingCustomers {
  constructor(private readonly d: { readonly clock: Clock; readonly audit: AuditLog; readonly customers: CustomerRepository; readonly consents: ConsentRepository }) {}

  async optedIn(db: DbOrTx): Promise<readonly { readonly id: string; readonly email: string }[]> {
    return this.d.customers.listOptedIn(db);
  }

  async optedInEmail(db: DbOrTx, customerId: string): Promise<string | null> {
    const c = await this.d.customers.findById(db, customerId as CustomerId);
    return c?.status === "active" && c.emailVerifiedAt && c.marketingConsentAt ? c.email : null;
  }

  async email(db: DbOrTx, customerId: string): Promise<string | null> {
    const c = await this.d.customers.findById(db, customerId as CustomerId);
    return c && c.status !== "deleted" ? c.email : null;
  }

  async withdraw(tx: Tx, rc: RequestContext, email: string): Promise<void> {
    const customer = await this.d.customers.findByEmail(tx, email);
    if (!customer?.marketingConsentAt) return;
    const now = this.d.clock.now();
    await this.d.consents.withdrawMarketing(tx, customer.id, now);
    await this.d.customers.setMarketingConsent(tx, customer.id, null, now);
    await this.d.audit.record(tx, rc, { action: "customer.consent.marketing_withdrawn", entityType: "customer", entityId: customer.id, details: { via: "unsubscribe_link" } });
  }
}
