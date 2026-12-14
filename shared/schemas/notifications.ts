import { z } from "zod";
import { PhoneInput } from "./checkout";

// Notifications (prompt 11): owner settings, the messages log and retries. Client-safe.

export const OUTBOX_STATUSES = ["pending", "processing", "sent", "failed", "dead"] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

/** Owner settings for messages. The free revisions are the proofs module's setting, edited here too. */
export const NotificationSettingsInput = z.strictObject({
  // Trim before checking, so an address pasted with stray spaces is accepted.
  supportEmail: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254, "Use at most 254 characters.")),
  whatsappNumber: PhoneInput,
  googleReviewUrl: z
    .string()
    .trim()
    .max(300, "Use at most 300 characters.")
    .refine((v) => v === "" || /^https:\/\/[^\s"'<>]+$/.test(v), "Use an https:// link, or leave it empty.")
    .transform((v) => (v === "" ? null : v)),
  quietHoursEnabled: z.boolean(),
  freeRevisions: z.coerce.number().int("Use a whole number.").min(0, "Use 0 or more.").max(20, "Use at most 20."),
});
export type NotificationSettingsInput = z.input<typeof NotificationSettingsInput>;

export interface NotificationSettingsDto {
  readonly supportEmail: string;
  /** E.164, e.g. +94771234567. */
  readonly whatsappNumber: string;
  readonly googleReviewUrl: string | null;
  readonly quietHoursEnabled: boolean;
  readonly freeRevisions: number;
}

/** Keyset cursor: the last row of the previous page. The id breaks ties between rows queued together. */
export const MessageCursor = z.strictObject({ createdAt: z.iso.datetime(), id: z.uuid() });
export type MessageCursor = z.infer<typeof MessageCursor>;

export const MessageListInput = z.strictObject({
  status: z.enum(OUTBOX_STATUSES).optional(),
  before: MessageCursor.optional(),
});
export type MessageListInput = z.input<typeof MessageListInput>;

export const RetryMessageInput = z.strictObject({ id: z.uuid("Choose a message.") });
export type RetryMessageInput = z.input<typeof RetryMessageInput>;

/** One outbox row for the owner's log: no payload, no recipient, no personal data. */
export interface MessageLogEntryDto {
  readonly id: string;
  readonly type: string;
  readonly status: OutboxStatus;
  readonly attempts: number;
  readonly orderNumber: string | null;
  /** Error class and short reason only (never the recipient or the message). */
  readonly lastError: string | null;
  readonly createdAt: string;
  readonly nextAttemptAt: string;
  readonly sentAt: string | null;
}

export interface MessageLogDto {
  readonly items: readonly MessageLogEntryDto[];
  readonly nextBefore: MessageCursor | null;
  readonly counts: Readonly<Record<OutboxStatus, number>>;
}
