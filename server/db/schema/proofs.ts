import "server-only";
import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, isHex64, timestamptz } from "./columns";
import { uploads } from "./media";
import { orders, proofChannelEnum } from "./orders";

// Design proofs. A proof link carries a hashed token AND needs the owning customer's session
// (security rule); staff can also record a decision on the customer's behalf.

export const proofDecisionEnum = pgEnum("proof_decision", ["pending", "approved", "changes_requested"]);
export const proofDeciderEnum = pgEnum("proof_decider", ["customer", "staff"]);

export const proofs = pgTable(
  "proofs",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    uploadId: uuid("upload_id").notNull().references(() => uploads.id, { onDelete: "restrict" }),
    /** The watermarked WebP customers see (prompt 10). Null for PDF proofs, which have no preview. */
    previewUploadId: uuid("preview_upload_id").references(() => uploads.id, { onDelete: "restrict" }),
    tokenHash: text("token_hash").notNull(),
    sentVia: proofChannelEnum("sent_via").notNull(),
    sentAt: timestamptz("sent_at").notNull(),
    message: text("message"),
    decision: proofDecisionEnum("decision").notNull().default("pending"),
    decidedAt: timestamptz("decided_at"),
    decidedIp: text("decided_ip"),
    decidedByType: proofDeciderEnum("decided_by_type"),
    decidedById: uuid("decided_by_id"),
    customerNote: text("customer_note"),
    /** When staff record the decision for the customer: how the customer answered (e.g. on WhatsApp). */
    evidenceNote: text("evidence_note"),
    expiresAt: timestamptz("expires_at").notNull(),
    /** Reminder emails queued for this proof (prompt 12): at most 2, 48 hours apart. */
    remindersSent: integer("reminders_sent").notNull().default(0),
    lastRemindedAt: timestamptz("last_reminded_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("proofs_order_version_uq").on(t.orderId, t.version),
    uniqueIndex("proofs_token_hash_uq").on(t.tokenHash),
    index("proofs_decision_sent_idx").on(t.decision, t.sentAt),
    index("proofs_order_idx").on(t.orderId),
    check("proofs_version_positive", sql`${t.version} >= 1`),
    check("proofs_reminders_sent_range", sql`${t.remindersSent} between 0 and 2`),
    check("proofs_reminded_at_set", sql`(${t.remindersSent} = 0) = (${t.lastRemindedAt} is null)`),
    check("proofs_token_hash_format", isHex64(t.tokenHash)),
    check("proofs_customer_note_length", sql`${t.customerNote} is null or char_length(${t.customerNote}) <= 1000`),
    check("proofs_evidence_note_length", sql`${t.evidenceNote} is null or char_length(${t.evidenceNote}) <= 1000`),
    // Only staff-recorded decisions carry evidence.
    check("proofs_evidence_is_staff", sql`${t.evidenceNote} is null or ${t.decidedByType} = 'staff'`),
    // A decision is recorded completely or not at all.
    check(
      "proofs_decision_complete",
      sql`(${t.decision} = 'pending') = (${t.decidedAt} is null) and (${t.decidedAt} is null) = (${t.decidedByType} is null) and (${t.decidedByType} is null) = (${t.decidedById} is null)`,
    ),
  ],
);
