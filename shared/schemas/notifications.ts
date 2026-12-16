import { z } from "zod";

// Notifications (prompt 11): the settings DTO, the messages log and retries. Client-safe.

export const OUTBOX_STATUSES = ["pending", "processing", "sent", "failed", "dead"] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

/** The message settings the notifications module reads (edited in Admin → Settings since prompt 13). */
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
