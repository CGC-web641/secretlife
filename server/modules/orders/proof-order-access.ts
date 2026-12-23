import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import type { OrderStage } from "@/shared/schemas/orders";
import type { OrderEventEntry, OrderTransitions, StageMove } from "./order-transitions";
import type { CustomerOrderRepository } from "./ports";
import type { StaffOrderReader } from "./staff-ports";

/** An order as the proofs module needs it. */
export interface ProofOrderRecord {
  readonly id: string;
  readonly number: string;
  readonly stage: OrderStage;
  readonly customerId: string;
  readonly contactName: string;
  /** E.164, e.g. +94771234567. */
  readonly phone: string;
  readonly proofChannel: "whatsapp" | "email";
}

export interface ProofOrderAccessDeps {
  readonly orders: StaffOrderReader;
  readonly customerOrders: CustomerOrderRepository;
  readonly transitions: OrderTransitions;
}

/**
 * The proofs module's way into orders (prompt 10): reads the order a proof belongs to and moves it
 * through the same state machine and conditional update as the staff board.
 */
export class ProofOrderAccess {
  constructor(private readonly d: ProofOrderAccessDeps) {}

  async find(db: DbOrTx, orderId: string): Promise<ProofOrderRecord | null> {
    const row = await this.d.orders.findById(db, orderId);
    return row ? { id: row.id, number: row.number, stage: row.stage, customerId: row.customerId, contactName: row.contactName, phone: row.phone, proofChannel: row.proofChannel } : null;
  }

  /** The order with this number if it belongs to the customer, otherwise null. */
  async findForCustomer(db: DbOrTx, customerId: CustomerId, number: string): Promise<ProofOrderRecord | null> {
    const row = await this.d.customerOrders.findByNumberForCustomer(db, customerId, number);
    return row ? this.find(db, row.id) : null;
  }

  /** The order's lines (no photos or personalisation), for the proof page. */
  async items(db: DbOrTx, orderId: string): Promise<readonly { readonly productName: string; readonly sizeLabel: string; readonly colourName: string | null; readonly frameTypeName: string | null; readonly qty: number }[]> {
    return (await this.d.orders.items(db, orderId)).map((item) => ({ productName: item.productName, sizeLabel: item.sizeLabel, colourName: item.colourName, frameTypeName: item.frameTypeName, qty: item.qty }));
  }

  move(tx: Tx, rc: RequestContext, move: StageMove): Promise<void> {
    return this.d.transitions.move(tx, rc, move);
  }

  record(tx: Tx, rc: RequestContext, entry: OrderEventEntry): Promise<void> {
    return this.d.transitions.record(tx, rc, entry);
  }
}
