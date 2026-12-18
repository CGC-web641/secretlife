import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Tx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import type { Logger } from "@/server/lib/logger";
import type { Outbox, OutboxMessage } from "@/server/lib/outbox/outbox";
import type { PaymentOrderStore } from "./ports";

export interface JournalEntry {
  readonly order: { readonly id: string; readonly number: string };
  /** Dotted event and audit action, e.g. `payment.succeeded`. */
  readonly type: string;
  /** Ids, codes and amounts only: never personal data. */
  readonly details?: Readonly<Record<string, unknown>>;
  readonly messages?: readonly OutboxMessage[];
}

export interface ReviewFlag {
  readonly order: JournalEntry["order"];
  /** Short code, e.g. `amount_mismatch`, `duplicate_payment`. */
  readonly reason: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

/** Alert for the owner (needs-review, chargebacks). Deduped per order and reason. */
export function alert(order: { readonly id: string; readonly number: string }, reason: string): OutboxMessage {
  return { type: "alert.payment_review", payload: { orderId: order.id, number: order.number, reason }, dedupeKey: `alert.payment_review:${order.id}:${reason}` };
}

/**
 * Records a payment change in the same transaction as the change itself: an order event the
 * customer and staff timelines show, an audit row, and any outbox messages (R-5, R-6).
 */
export class PaymentJournal {
  constructor(
    private readonly d: {
      readonly clock: Clock;
      readonly random: Random;
      readonly audit: AuditLog;
      readonly outbox: Outbox;
      readonly log: Logger;
      readonly orders: PaymentOrderStore;
    },
  ) {}

  async record(tx: Tx, rc: RequestContext, entry: JournalEntry): Promise<void> {
    const details = entry.details ?? {};
    await this.d.orders.addEvent(tx, { id: this.d.random.uuid(), orderId: entry.order.id, type: entry.type, rc, data: details, now: this.d.clock.now() });
    await this.d.audit.record(tx, rc, { action: entry.type, entityType: "order", entityId: entry.order.id, details });
    for (const message of entry.messages ?? []) await this.d.outbox.enqueue(tx, message);
  }

  /** Flags the order for the owner's review and alerts them. Changes no payment state. */
  async flagForReview(tx: Tx, rc: RequestContext, flag: ReviewFlag): Promise<void> {
    const { order, reason, details = {} } = flag;
    await this.d.orders.markNeedsReview(tx, order.id, this.d.clock.now());
    await this.record(tx, rc, { order, type: "payment.needs_review", details: { reason, ...details }, messages: [alert(order, reason)] });
    this.d.log.warn("payments.needs_review", { orderId: order.id, reason });
  }
}
