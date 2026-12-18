import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ConflictError, NotFoundError } from "@/server/lib/errors";
import type { Outbox, OutboxMessage } from "@/server/lib/outbox/outbox";
import type { OrderStage } from "@/shared/schemas/orders";
import { assertTransition, stageActorOf } from "./domain/order-state-machine";
import type { StaffOrderReader, StaffOrderRecord, StaffOrderWriter } from "./staff-ports";

export const STALE_ORDER_MESSAGE = "Order was updated by someone else, refresh";

export interface OrderRef {
  readonly id: string;
  readonly number: string;
  readonly stage: OrderStage;
}

export interface OrderEventEntry {
  readonly order: Pick<OrderRef, "id" | "number">;
  /** Order event type and audit action, e.g. `order.design_started`. */
  readonly event: string;
  /** Audit action when it differs from the event type (audit actions need a dot: `order.note_added`). */
  readonly action?: string;
  /** Stored on the order event (staff timeline). Notes may be free text. */
  readonly data?: Readonly<Record<string, unknown>>;
  /** Audit details: ids, codes and stages only, never free text or personal data. */
  readonly audit?: Readonly<Record<string, unknown>>;
  readonly messages?: readonly OutboxMessage[];
}

export interface StageMove extends OrderEventEntry {
  readonly order: OrderRef;
  /** The stage the caller expects the order to be in. Anything else is a stale view: 409. */
  readonly from: OrderStage;
  readonly to: OrderStage;
  readonly cancelledReason?: string;
}

export interface OrderTransitionDeps {
  readonly clock: Clock;
  readonly random: Random;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly orders: StaffOrderWriter;
}

/**
 * Applies stage changes for the orders and proofs modules: the state machine decides whether the
 * actor may make the change, a conditional UPDATE makes it (zero rows: someone else got there
 * first), and the order event, audit row and outbox messages are written in the same transaction.
 */
export class OrderTransitions {
  constructor(private readonly d: OrderTransitionDeps) {}

  /**
   * Moves an order inside the caller's transaction.
   * @throws ConflictError when the order isn't in `from` any more, ForbiddenError when the actor's
   *   role may not make this change.
   */
  async move(tx: Tx, rc: RequestContext, move: StageMove): Promise<void> {
    if (move.order.stage !== move.from) throw new ConflictError(STALE_ORDER_MESSAGE);
    assertTransition(move.from, move.to, stageActorOf(rc.actor));
    const now = this.d.clock.now();
    const change = { orderId: move.order.id, from: move.from, to: move.to, now, ...(move.cancelledReason ? { cancelledReason: move.cancelledReason } : {}) };
    if (!(await this.d.orders.changeStage(tx, change))) throw new ConflictError(STALE_ORDER_MESSAGE);
    await this.record(tx, rc, { ...move, audit: { from: move.from, to: move.to, ...move.audit } });
  }

  /** Writes an order event, its audit row and any outbox messages (no stage change). */
  async record(tx: Tx, rc: RequestContext, entry: OrderEventEntry): Promise<void> {
    const now = this.d.clock.now();
    await this.d.orders.addEvent(tx, { id: this.d.random.uuid(), orderId: entry.order.id, type: entry.event, rc, data: entry.data ?? {}, now });
    await this.d.audit.record(tx, rc, { action: entry.action ?? entry.event, entityType: "order", entityId: entry.order.id, details: { number: entry.order.number, ...entry.audit } });
    for (const message of entry.messages ?? []) await this.d.outbox.enqueue(tx, message);
  }
}

/** Loads an order for a staff action. @throws NotFoundError. */
export async function requireOrder(db: DbOrTx, orders: Pick<StaffOrderReader, "findById">, orderId: string): Promise<StaffOrderRecord> {
  const order = await orders.findById(db, orderId);
  if (!order) throw new NotFoundError("We couldn't find that order.");
  return order;
}
