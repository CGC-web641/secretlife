import "server-only";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError } from "@/server/lib/errors";
import type { CustomerAuthDeps } from "./customer-deps";
import type { AddressRepository, ConsentRepository, CustomerNewsletter, CustomerOrders, CustomerRecord, CustomerReviews } from "./ports";

// PDPA data-subject requests (export and erasure), shared by the customer's own privacy page and
// the owner's Admin → Customers tools, so both produce the same export and the same erasure.

export const DELETE_BLOCKED_MESSAGE =
  "You have an order that isn't finished yet, so we can't delete your account now. Message us on WhatsApp and we'll help.";

export interface CustomerDataDeps extends CustomerAuthDeps {
  readonly addresses: AddressRepository;
  readonly consents: ConsentRepository;
  readonly orders: CustomerOrders;
  readonly newsletter: CustomerNewsletter;
  readonly reviews: CustomerReviews;
}

/** Replacement values: unique per account, not an address anyone can receive mail at. */
export function anonymisedFields(id: CustomerId, unusablePasswordHash: string): { email: string; fullName: string; passwordHash: string } {
  return { email: `deleted-${id}@deleted.invalid`, fullName: "Deleted customer", passwordHash: unusablePasswordHash };
}

/** Everything held about one customer, as plain JSON. */
export async function exportCustomerData(d: CustomerDataDeps, customer: CustomerRecord): Promise<Record<string, unknown>> {
  const [addresses, consents, orders, newsletter, reviews] = await Promise.all([
    d.addresses.listForCustomer(d.db, customer.id),
    d.consents.listForCustomer(d.db, customer.id),
    d.orders.exportForCustomer(d.db, customer.id),
    d.newsletter.exportFor(d.db, customer.email),
    d.reviews.exportForCustomer(d.db, customer.id),
  ]);
  return {
    exportedAt: d.clock.now().toISOString(),
    account: {
      fullName: customer.fullName, email: customer.email, emailVerifiedAt: customer.emailVerifiedAt?.toISOString() ?? null,
      createdAt: customer.createdAt.toISOString(), lastLoginAt: customer.lastLoginAt?.toISOString() ?? null,
      termsVersion: customer.termsVersion, termsAcceptedAt: customer.termsAcceptedAt.toISOString(), privacyVersion: customer.privacyVersion,
    },
    addresses: addresses.map(({ id: _id, customerId: _c, createdAt, ...rest }) => ({ ...rest, createdAt: createdAt.toISOString() })),
    consents: consents.map((c) => ({ ...c, grantedAt: c.grantedAt.toISOString(), withdrawnAt: c.withdrawnAt?.toISOString() ?? null })),
    newsletter,
    orders,
    reviews,
  };
}

/**
 * Erases an account: anonymises it and its orders (totals are kept for accounting), deletes
 * addresses, sessions and product reviews, withdraws consents, audits `action` and queues the photo clean-up.
 * @throws ConflictError while an order is unfinished.
 */
export async function eraseCustomer(d: CustomerDataDeps, rc: RequestContext, customer: CustomerRecord, action: string): Promise<void> {
  if (await d.orders.hasOrdersBlockingDeletion(d.db, customer.id, d.clock.now())) throw new ConflictError(DELETE_BLOCKED_MESSAGE);
  const unusable = await d.hasher.hash(d.random.token(32));
  await d.tx.run(async (tx) => {
    const now = d.clock.now();
    await d.orders.anonymiseForCustomer(tx, customer.id, now);
    await d.addresses.removeAllForCustomer(tx, customer.id);
    await d.consents.withdrawAll(tx, customer.id, now);
    await d.newsletter.forget(tx, customer.email);
    await d.reviews.eraseForCustomer(tx, customer.id);
    await d.sessions.revokeAll(tx, customer.id);
    await d.customers.anonymise(tx, customer.id, anonymisedFields(customer.id, unusable), now);
    await d.audit.record(tx, rc, { action, entityType: "customer", entityId: customer.id });
    // The uploads module consumes this (the retention job) and schedules the customer's photos for deletion.
    await d.outbox.enqueue(tx, { type: "customer.deleted", payload: { customerId: customer.id }, dedupeKey: `customer.deleted:${customer.id}` });
  });
}
