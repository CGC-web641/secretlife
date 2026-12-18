import "server-only";
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { adminUsers } from "./auth";
import { createdAt, id, timestamptz, updatedAt } from "./columns";
import { uploads } from "./media";
import { orders } from "./orders";

// PayHere payments (prompt 02 field list; TODO(payhere-docs): re-check against
// PAYHERE_SECURE_CHECKOUT.md §4 when the guide is added). Financial records are never
// cascade-deleted with an order: deleting an order that has them is restricted.

export const paymentAttemptStatusEnum = pgEnum("payment_attempt_status", [
  "pending",
  "success",
  "failed",
  "cancelled",
  "charged_back",
  "expired",
]);
export const paymentEventSourceEnum = pgEnum("payment_event_source", ["notify", "reconcile"]);
export const refundStatusEnum = pgEnum("refund_status", ["requested", "succeeded", "failed"]);

/** One row per PayHere checkout attempt (SL2052-1, SL2052-2, ...). Retries never re-price. */
export const paymentAttempts = pgTable(
  "payment_attempts",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "restrict" }),
    attemptNo: integer("attempt_no").notNull(),
    payhereOrderId: text("payhere_order_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    /** Exactly the amount string sent to PayHere ("4190.00"), used to verify the notify. */
    amountStr: text("amount_str").notNull(),
    currency: text("currency").notNull().default("LKR"),
    status: paymentAttemptStatusEnum("status").notNull().default("pending"),
    payherePaymentId: text("payhere_payment_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("payment_attempts_payhere_order_id_uq").on(t.payhereOrderId),
    uniqueIndex("payment_attempts_payhere_payment_id_uq").on(t.payherePaymentId),
    uniqueIndex("payment_attempts_order_attempt_uq").on(t.orderId, t.attemptNo),
    // The reconciliation job's sweep of pending attempts (prompt 12).
    index("payment_attempts_status_created_idx").on(t.status, t.createdAt),
    check("payment_attempts_attempt_no_positive", sql`${t.attemptNo} >= 1`),
    check("payment_attempts_payhere_order_id_format", sql`${t.payhereOrderId} ~ '^SL[0-9]+-[0-9]+$'`),
    check("payment_attempts_amount_positive", sql`${t.amountCents} > 0`),
    check("payment_attempts_amount_str_format", sql`${t.amountStr} ~ '^[0-9]+\\.[0-9]{2}$'`),
    check("payment_attempts_currency_lkr", sql`${t.currency} = 'LKR'`),
  ],
);

/** Every notify or reconciliation result, stored redacted (no card holder, expiry or full card). */
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: id(),
    receivedAt: timestamptz("received_at").notNull(),
    payhereOrderId: text("payhere_order_id").notNull(),
    payherePaymentId: text("payhere_payment_id"),
    statusCode: integer("status_code").notNull(),
    sigValid: boolean("sig_valid").notNull(),
    amountMatch: boolean("amount_match").notNull(),
    processed: boolean("processed").notNull().default(false),
    source: paymentEventSourceEnum("source").notNull(),
    payloadRedacted: jsonb("payload_redacted").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    // Event dedupe: the same PayHere status for the same payment is processed once.
    uniqueIndex("payment_events_payment_status_uq")
      .on(t.payherePaymentId, t.statusCode)
      .where(sql`${t.payherePaymentId} is not null`),
    index("payment_events_payhere_order_idx").on(t.payhereOrderId),
  ],
);

export const refunds = pgTable(
  "refunds",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "restrict" }),
    attemptId: uuid("attempt_id").notNull().references(() => paymentAttempts.id, { onDelete: "restrict" }),
    amountCents: integer("amount_cents").notNull(),
    reason: text("reason").notNull(),
    adminId: uuid("admin_id").notNull().references(() => adminUsers.id, { onDelete: "restrict" }),
    payhereRef: text("payhere_ref"),
    status: refundStatusEnum("status").notNull().default("requested"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("refunds_order_idx").on(t.orderId),
    check("refunds_amount_positive", sql`${t.amountCents} > 0`),
  ],
);

export const bankVerifications = pgTable(
  "bank_verifications",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "restrict" }),
    slipUploadId: uuid("slip_upload_id").notNull().references(() => uploads.id, { onDelete: "restrict" }),
    bankRef: text("bank_ref").notNull(),
    verifiedBy: uuid("verified_by").notNull().references(() => adminUsers.id, { onDelete: "restrict" }),
    verifiedAt: timestamptz("verified_at").notNull(),
  },
  (t) => [uniqueIndex("bank_verifications_order_uq").on(t.orderId)],
);
