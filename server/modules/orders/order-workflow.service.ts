import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import {
  CancelOrderInput,
  InternalNoteInput,
  OrderIdInput,
  ProductionCheckInput,
  RecordApprovalInput,
  RecordChangesInput,
  type CancelResultDto,
  type OrderStage,
  type OrderTimelineEntryDto,
  type ProductionStep,
  type StageChangeDto,
} from "@/shared/schemas/orders";
import type { OrderStock } from "./order-stock";
import { requireOrder, type OrderTransitions } from "./order-transitions";
import { CANCELLED_PHOTO_DAYS } from "@/shared/retention";
import type { OrderMediaRetention, OrderStaffGuard, ProofDecisionRecorder, StaffOrderReader, StaffOrderWriter } from "./staff-ports";

/** A cancelled order's photos are deleted after a week (time to change one's mind about a refund). */
export const CANCELLED_RETENTION_MS = CANCELLED_PHOTO_DAYS * 24 * 60 * 60_000;
const PAID_STATUSES = new Set(["paid", "partially_refunded"]);

export interface OrderWorkflowDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly guard: OrderStaffGuard;
  readonly orders: StaffOrderReader;
  readonly writes: Pick<StaffOrderWriter, "setProductionCheck">;
  readonly transitions: OrderTransitions;
  readonly retention: OrderMediaRetention;
  readonly stock: OrderStock;
  /** From the proofs module: the current proof is marked decided with the stage change. */
  readonly proofs: ProofDecisionRecorder;
}

const changed = (order: { readonly id: string; readonly number: string }, stage: OrderStage): StageChangeDto => ({ orderId: order.id, number: order.number, stage });

/** Studio stage changes, the production checklist, cancellation and internal notes (prompt 09). */
export class OrderWorkflowService {
  constructor(private readonly d: OrderWorkflowDeps) {}

  /**
   * Designer or owner: new → designing.
   * @throws UnauthorizedError, ForbiddenError, NotFoundError, ConflictError (not new any more).
   */
  async startDesign(rc: RequestContext, raw: unknown): Promise<StageChangeDto> {
    await this.d.guard.requireRole(rc, "owner", "designer");
    const order = await requireOrder(this.d.db, this.d.orders, parseInput(OrderIdInput, raw).orderId);
    await this.d.tx.run((tx) => this.d.transitions.move(tx, rc, { order, from: "new", to: "designing", event: "order.design_started" }));
    return changed(order, "designing");
  }

  /**
   * Designer or owner records that the customer asked for changes outside the site (e.g. on
   * WhatsApp): proof_sent → designing, with the customer's request as the note.
   * @throws UnauthorizedError, ForbiddenError, ValidationError (note), NotFoundError, ConflictError.
   */
  async recordChangesRequested(rc: RequestContext, raw: unknown): Promise<StageChangeDto> {
    await this.d.guard.requireRole(rc, "owner", "designer");
    const input = parseInput(RecordChangesInput, raw);
    const order = await requireOrder(this.d.db, this.d.orders, input.orderId);
    await this.d.tx.run(async (tx) => {
      await this.d.transitions.move(tx, rc, { order, from: "proof_sent", to: "designing", event: "proof.changes_recorded", data: { note: input.note, source: "staff" } });
      await this.d.proofs.recordStaffDecision(tx, rc, { orderId: order.id, decision: "changes_requested", note: input.note });
    });
    return changed(order, "designing");
  }

  /**
   * Designer or owner records an approval the customer gave outside the site: proof_sent →
   * production, with where the approval came from as evidence.
   * @throws UnauthorizedError, ForbiddenError, ValidationError (evidence note), NotFoundError, ConflictError.
   */
  async recordApprovalReceived(rc: RequestContext, raw: unknown): Promise<StageChangeDto> {
    await this.d.guard.requireRole(rc, "owner", "designer");
    const input = parseInput(RecordApprovalInput, raw);
    const order = await requireOrder(this.d.db, this.d.orders, input.orderId);
    await this.d.tx.run(async (tx) => {
      await this.d.transitions.move(tx, rc, { order, from: "proof_sent", to: "production", event: "proof.approval_recorded", data: { evidenceNote: input.evidenceNote, source: "staff" } });
      await this.d.proofs.recordStaffDecision(tx, rc, { orderId: order.id, decision: "approved", note: input.evidenceNote });
    });
    return changed(order, "production");
  }

  /**
   * Designer or owner ticks or unticks a production step. Orders in production only.
   * @throws UnauthorizedError, ForbiddenError, NotFoundError, ConflictError (not in production).
   */
  async toggleProductionCheck(rc: RequestContext, raw: unknown): Promise<{ readonly orderId: string; readonly step: ProductionStep; readonly done: boolean }> {
    const admin = await this.d.guard.requireRole(rc, "owner", "designer");
    const input = parseInput(ProductionCheckInput, raw);
    const order = await requireOrder(this.d.db, this.d.orders, input.orderId);
    if (order.stage !== "production") throw new ConflictError("Only orders in production have a checklist. Refresh to see the latest stage.");
    await this.d.tx.run(async (tx) => {
      const check = { id: this.d.random.uuid(), orderId: order.id, step: input.step, done: input.done, adminId: admin.id, now: this.d.clock.now() };
      if (!(await this.d.writes.setProductionCheck(tx, check))) return;
      const details = { step: input.step, done: input.done };
      await this.d.transitions.record(tx, rc, { order, event: "order.production_check", data: details, audit: details });
    });
    return { orderId: order.id, step: input.step, done: input.done };
  }

  /**
   * Owner cancels an order that hasn't shipped. Queues `order.cancelled` for the customer, puts
   * its wall art back in stock and schedules the order's files for deletion in 7 days. Refunds are a separate owner decision:
   * `refundSuggested` tells the UI the order was paid.
   * @throws UnauthorizedError, ForbiddenError (designer), ValidationError (reason), NotFoundError, ConflictError (shipped or cancelled).
   */
  async cancel(rc: RequestContext, raw: unknown): Promise<CancelResultDto> {
    await this.d.guard.requireRole(rc, "owner");
    const input = parseInput(CancelOrderInput, raw);
    const order = await requireOrder(this.d.db, this.d.orders, input.orderId);
    const refundSuggested = PAID_STATUSES.has(order.paymentStatus);
    await this.d.tx.run(async (tx) => {
      await this.d.transitions.move(tx, rc, {
        order, from: order.stage, to: "cancelled", event: "order.cancelled", cancelledReason: input.reason,
        data: { reason: input.reason }, audit: { refundSuggested },
        messages: [{ type: "order.cancelled", payload: { orderId: order.id, number: order.number, refundSuggested }, dedupeKey: `order.cancelled:${order.id}` }],
      });
      await this.d.stock.release(tx, order.id);
      await this.d.retention.markForDeletion(tx, rc, { ownerRef: order.id, after: new Date(this.d.clock.now().getTime() + CANCELLED_RETENTION_MS) });
    });
    return { ...changed(order, "cancelled"), refundSuggested };
  }

  /**
   * Designer or owner adds an internal note (an order event of type `note`; never shown to customers).
   * @throws UnauthorizedError, ForbiddenError, ValidationError, NotFoundError.
   */
  async addInternalNote(rc: RequestContext, raw: unknown): Promise<OrderTimelineEntryDto> {
    await this.d.guard.requireRole(rc, "owner", "designer");
    const input = parseInput(InternalNoteInput, raw);
    const order = await requireOrder(this.d.db, this.d.orders, input.orderId);
    await this.d.tx.run((tx) => this.d.transitions.record(tx, rc, { order, event: "note", action: "order.note_added", data: { text: input.text } }));
    const events = await this.d.orders.events(this.d.db, order.id);
    const note = events.filter((e) => e.type === "note").at(-1);
    return { id: note?.id ?? "", type: "note", at: (note?.createdAt ?? this.d.clock.now()).toISOString(), actorType: "admin", text: input.text };
  }
}
