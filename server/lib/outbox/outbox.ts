import "server-only";
import type { Tx } from "@/server/db/client";

export interface OutboxMessage {
  /** Message type, matched by the notifications module's registry, e.g. `email.order_confirmation`. */
  readonly type: string;
  /** Ids and references only; the sender loads current data when it delivers. */
  readonly payload: Readonly<Record<string, unknown>>;
  /** If set, a second message with the same key is ignored. */
  readonly dedupeKey?: string;
  /** Deliver no earlier than this (defaults to now). */
  readonly notBefore?: Date;
}

/**
 * Queues side effects (emails, alerts) inside the business transaction (R-6). Delivery
 * happens later, outside any transaction, in the notifications module.
 */
export interface Outbox {
  enqueue(tx: Tx, message: OutboxMessage): Promise<void>;
}

/** Queues many messages at once (a campaign's recipients). Same rules as `enqueue`. */
export interface BulkOutbox {
  enqueueMany(tx: Tx, messages: readonly OutboxMessage[]): Promise<void>;
}

/**
 * Encryption context for a raw link token carried in an outbox payload (`tokenEnc`), bound to the
 * message type and the record it belongs to, so a ciphertext can't be replayed in another message.
 */
export function outboxTokenContext(type: string, ref: string): string {
  return `outbox:${type}:${ref}`;
}
