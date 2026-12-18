import "server-only";
import { sql } from "drizzle-orm";
import { check, index, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, timestamptz } from "./columns";
import { customers } from "./customers";
import { orders } from "./orders";

// PDPA consent history (compliance rule 1). Every grant is a row; withdrawing sets
// withdrawn_at, never deletes, so we can show exactly what was agreed and when.
//   marketing_email  - account level, separate unticked opt-in
//   gallery          - per order: use this order's photos in a gallery/social post/ad
//   gallery_children - per order: explicit parental consent when the photos show children

export const consentPurposeEnum = pgEnum("consent_purpose", ["marketing_email", "gallery", "gallery_children"]);

export const consents = pgTable(
  "consents",
  {
    id: id(),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "cascade" }),
    purpose: consentPurposeEnum("purpose").notNull(),
    /** Version of the wording (shared/legal), plus the exact text shown. */
    version: text("version").notNull(),
    wording: text("wording").notNull(),
    grantedAt: timestamptz("granted_at").notNull(),
    withdrawnAt: timestamptz("withdrawn_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("consents_customer_purpose_idx").on(t.customerId, t.purpose),
    // One active grant per account purpose, and per order purpose.
    uniqueIndex("consents_active_account_uq")
      .on(t.customerId, t.purpose)
      .where(sql`${t.withdrawnAt} is null and ${t.orderId} is null`),
    uniqueIndex("consents_active_order_uq")
      .on(t.orderId, t.purpose)
      .where(sql`${t.withdrawnAt} is null and ${t.orderId} is not null`),
    check(
      "consents_scope_matches_purpose",
      sql`(${t.purpose} = 'marketing_email') = (${t.orderId} is null)`,
    ),
    check("consents_withdrawn_after_granted", sql`${t.withdrawnAt} is null or ${t.withdrawnAt} >= ${t.grantedAt}`),
  ],
);
