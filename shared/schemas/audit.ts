import { z } from "zod";
import { isIsoDate } from "@/shared/colombo-date";

// The owner's audit-log viewer (prompt 13). Client-safe.

/** Who acted. `anonymous` covers signed-out visitors (failed logins, sign-ups). */
export const AUDIT_ACTOR_TYPES = ["admin", "customer", "system", "payhere", "anonymous"] as const;
export type AuditActorType = (typeof AUDIT_ACTOR_TYPES)[number];

/** Longest export window, in days. */
export const AUDIT_EXPORT_MAX_DAYS = 92;
/** Most rows in one export file. */
export const AUDIT_EXPORT_MAX_ROWS = 10_000;

const isoDate = z.string().refine(isIsoDate, "Choose a valid date.");
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const AuditFilterShape = {
  actorType: optional(z.enum(AUDIT_ACTOR_TYPES)),
  /** An admin user's or customer's id, or a job name for the system actor. */
  actorId: optional(z.string().trim().max(80).regex(/^[A-Za-z0-9_.:-]+$/, "Use the id as shown.")),
  /** Matches actions that start with this, e.g. `payment.` or `settings.updated`. */
  action: optional(z.string().trim().toLowerCase().max(80).regex(/^[a-z0-9_.]+$/, "Use letters, digits, dots and underscores.")),
  entityType: optional(z.string().trim().toLowerCase().max(40).regex(/^[a-z0-9_]+$/, "Use letters, digits and underscores.")),
  entityId: optional(z.string().trim().max(80).regex(/^[A-Za-z0-9_.:-]+$/, "Use the id as shown.")),
  /** Colombo dates, both inclusive. */
  from: optional(isoDate),
  to: optional(isoDate),
};

const ordered = (range: { readonly from?: string | undefined; readonly to?: string | undefined }): boolean => !range.from || !range.to || range.from <= range.to;
const ORDER_MESSAGE = { path: ["to"], message: "The end date must be on or after the start date." };

export const AuditListInput = z
  .strictObject({
    ...AuditFilterShape,
    cursor: optional(z.string().max(200)),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine(ordered, ORDER_MESSAGE);
export type AuditListInput = z.input<typeof AuditListInput>;

export const AuditExportInput = z
  .strictObject({ ...AuditFilterShape, from: isoDate, to: isoDate })
  .refine(ordered, ORDER_MESSAGE);
export type AuditExportInput = z.input<typeof AuditExportInput>;

export interface AuditEntryDto {
  readonly id: string;
  /** ISO timestamp. */
  readonly occurredAt: string;
  readonly actorType: AuditActorType;
  readonly actorId: string | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly requestId: string;
  readonly ip: string | null;
  readonly details: Readonly<Record<string, unknown>>;
}

export interface AuditPageDto {
  readonly items: readonly AuditEntryDto[];
  readonly nextCursor: string | null;
}

export interface AuditExportDto {
  readonly fileName: string;
  readonly csv: string;
  readonly rows: number;
  /** True when the range had more rows than one file holds. */
  readonly truncated: boolean;
}
