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
