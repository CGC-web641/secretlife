import "server-only";
import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { createdAt, id, timestamptz } from "./columns";

// Every stored file: customer photos, bank slips, proofs and catalogue images.
// Private files live in the private R2 bucket and are reached only through signed URLs.

export const uploadPurposeEnum = pgEnum("upload_purpose", ["photo", "slip", "proof", "product_image", "category_image"]);
export const uploadStatusEnum = pgEnum("upload_status", ["pending", "verified", "rejected", "deleted"]);
export const uploadOwnerTypeEnum = pgEnum("upload_owner_type", ["cart", "order", "customer", "admin"]);

export const uploads = pgTable(
  "uploads",
  {
    id: id(),
    key: text("key").notNull(),
    purpose: uploadPurposeEnum("purpose").notNull(),
    status: uploadStatusEnum("status").notNull().default("pending"),
    /** What the browser said before the upload; never trusted, only compared. */
    declaredType: text("declared_type").notNull(),
    declaredBytes: integer("declared_bytes").notNull(),
    /** What verification found (magic bytes, re-encode). Set when verified. */
    mime: text("mime"),
    bytes: integer("bytes"),
    width: integer("width"),
    height: integer("height"),
    sha256: text("sha256"),
    thumbKey: text("thumb_key"),
    originalName: text("original_name"),
    ownerType: uploadOwnerTypeEnum("owner_type").notNull(),
    ownerRef: text("owner_ref").notNull(),
    rejectReason: text("reject_reason"),
    /** Retention: the jobs module deletes the object and marks the row deleted after this. */
    deleteAfter: timestamptz("delete_after"),
    createdAt: createdAt(),
    verifiedAt: timestamptz("verified_at"),
  },
  (t) => [
    uniqueIndex("uploads_key_uq").on(t.key),
    index("uploads_owner_idx").on(t.ownerType, t.ownerRef),
    index("uploads_retention_idx").on(t.status, t.deleteAfter),
    check("uploads_declared_bytes_positive", sql`${t.declaredBytes} > 0`),
    check("uploads_bytes_positive", sql`${t.bytes} is null or ${t.bytes} > 0`),
    check("uploads_dimensions_positive", sql`(${t.width} is null or ${t.width} > 0) and (${t.height} is null or ${t.height} > 0)`),
    check("uploads_sha256_format", sql`${t.sha256} is null or ${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check("uploads_original_name_length", sql`${t.originalName} is null or char_length(${t.originalName}) <= 255`),
    check(
      "uploads_verified_complete",
      sql`${t.status} <> 'verified' or (${t.mime} is not null and ${t.bytes} is not null and ${t.sha256} is not null and ${t.verifiedAt} is not null)`,
    ),
    check("uploads_rejected_has_reason", sql`${t.status} <> 'rejected' or ${t.rejectReason} is not null`),
  ],
);
