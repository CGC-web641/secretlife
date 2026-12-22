import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, ValidationError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { OrderIdInput, PRODUCTION_STEPS, ShipInput, type StageChangeDto } from "@/shared/schemas/orders";
import { requireOrder, type OrderTransitions } from "./order-transitions";
import type { OrderMediaRetention, OrderSettingsSource, OrderStaffGuard, StaffOrderReader, StaffOrderWriter } from "./staff-ports";

const DAY_MS = 24 * 60 * 60_000;
const CHECKLIST_MESSAGE = "Tick every production step first.";

export interface ShippingDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly guard: OrderStaffGuard;
  readonly orders: StaffOrderReader;
  readonly writes: Pick<StaffOrderWriter, "insertShipment">;
  readonly transitions: OrderTransitions;
  readonly retention: OrderMediaRetention;
  readonly settings: OrderSettingsSource;
}

/** Finishes an order and hands it to the courier (prompt 09, ADR 0033). */
export class ShippingService {
  constructor(private readonly d: ShippingDeps) {}

  /**
   * Designer or owner: the order is done. Queues `order.ready_to_ship`, which tells the customer the
   * courier gets it in the next 2–3 days. Orders in production need every step ticked; orders with only
   * ready-made wall art can go straight from new or designing.
   * @throws UnauthorizedError, ForbiddenError, ValidationError (checklist incomplete), NotFoundError,
   *   ConflictError (unpaid, still waiting for a design or proof, ready already, shipped or cancelled).
   */
  async markReady(rc: RequestContext, raw: unknown): Promise<StageChangeDto> {
    await this.d.guard.requireRole(rc, "owner", "designer");
    const order = await requireOrder(this.d.db, this.d.orders, parseInput(OrderIdInput, raw).orderId);
    if (order.stage === "production") await this.checkSteps(order.id);
    else if (!order.wallArtOnly) throw new ConflictError("This order has a personalised frame. Mark it ready once it's approved and produced.");
    await this.d.tx.run((tx) => this.d.transitions.move(tx, rc, {
      order, from: order.stage, to: "ready_to_ship", event: "order.ready_to_ship",
      messages: [{ type: "order.ready_to_ship", payload: { orderId: order.id, number: order.number }, dedupeKey: `order.ready_to_ship:${order.id}` }],
    }));
    return { orderId: order.id, number: order.number, stage: "ready_to_ship" };
  }

  /**
   * Designer or owner: ready to ship → shipped, or straight from production once every step is done. Records the
   * shipment, queues `order.shipped` when `notifyCustomer` is set, and schedules the order's
   * photos and proofs for deletion `retention days` after shipping.
   * @throws UnauthorizedError, ForbiddenError, ValidationError (courier not in settings, tracking
   *   format, checklist incomplete), NotFoundError, ConflictError (not finished, shipped already).
   */
  async ship(rc: RequestContext, raw: unknown): Promise<StageChangeDto> {
    const admin = await this.d.guard.requireRole(rc, "owner", "designer");
    const input = parseInput(ShipInput, raw);
    const order = await requireOrder(this.d.db, this.d.orders, input.orderId);
    await this.checkCourier(input.courier);
    const from = order.stage === "ready_to_ship" ? "ready_to_ship" : "production";
    if (from === "production") await this.checkSteps(order.id);
    const retentionDays = await this.d.settings.photoRetentionDays(this.d.db);
    await this.d.tx.run(async (tx) => {
      const shippedAt = this.d.clock.now();
      const shipment = { id: this.d.random.uuid(), orderId: order.id, courier: input.courier, tracking: input.tracking, shippedAt, shippedBy: admin.id };
      if (!(await this.d.writes.insertShipment(tx, shipment))) throw new ConflictError("This order has shipped already.");
      const notice = { type: "order.shipped", payload: { orderId: order.id, number: order.number, courier: input.courier, tracking: input.tracking }, dedupeKey: `order.shipped:${order.id}` };
      await this.d.transitions.move(tx, rc, {
        order, from, to: "shipped", event: "order.shipped",
        data: { courier: input.courier, tracking: input.tracking, notifyCustomer: input.notifyCustomer },
        audit: { courier: input.courier, notifyCustomer: input.notifyCustomer },
        messages: input.notifyCustomer ? [notice] : [],
      });
      await this.d.retention.markForDeletion(tx, rc, { ownerRef: order.id, after: new Date(shippedAt.getTime() + retentionDays * DAY_MS) });
    });
    return { orderId: order.id, number: order.number, stage: "shipped" };
  }

  private async checkCourier(courier: string): Promise<void> {
    const couriers = await this.d.settings.couriers(this.d.db);
    if (!couriers.includes(courier)) throw new ValidationError(undefined, { courier: ["Choose one of the couriers in the list."] });
  }

  private async checkSteps(orderId: string): Promise<void> {
    const done = new Set((await this.d.orders.productionChecks(this.d.db, orderId)).map((check) => check.step));
    if (!PRODUCTION_STEPS.every((step) => done.has(step))) {
      throw new ValidationError(CHECKLIST_MESSAGE, { _form: [CHECKLIST_MESSAGE] });
    }
  }
}
