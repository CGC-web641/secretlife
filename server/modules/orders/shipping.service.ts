import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, ValidationError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { PRODUCTION_STEPS, ShipInput, type StageChangeDto } from "@/shared/schemas/orders";
import { requireOrder, type OrderTransitions } from "./order-transitions";
import type { OrderMediaRetention, OrderSettingsSource, OrderStaffGuard, StaffOrderReader, StaffOrderWriter } from "./staff-ports";

const DAY_MS = 24 * 60 * 60_000;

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

/** Hands an order to the courier (prompt 09). */
export class ShippingService {
  constructor(private readonly d: ShippingDeps) {}

  /**
   * Designer or owner: production → shipped once every production step is done. Records the
   * shipment, queues `order.shipped` when `notifyCustomer` is set, and schedules the order's
   * photos and proofs for deletion `retention days` after shipping.
   * @throws UnauthorizedError, ForbiddenError, ValidationError (courier not in settings, tracking
   *   format, checklist incomplete), NotFoundError, ConflictError (not in production, shipped already).
   */
  async ship(rc: RequestContext, raw: unknown): Promise<StageChangeDto> {
    const admin = await this.d.guard.requireRole(rc, "owner", "designer");
    const input = parseInput(ShipInput, raw);
    const order = await requireOrder(this.d.db, this.d.orders, input.orderId);
    await this.checkReady(order.id, input.courier);
    const retentionDays = await this.d.settings.photoRetentionDays(this.d.db);
    await this.d.tx.run(async (tx) => {
      const shippedAt = this.d.clock.now();
      const shipment = { id: this.d.random.uuid(), orderId: order.id, courier: input.courier, tracking: input.tracking, shippedAt, shippedBy: admin.id };
      if (!(await this.d.writes.insertShipment(tx, shipment))) throw new ConflictError("This order has shipped already.");
      const notice = { type: "order.shipped", payload: { orderId: order.id, number: order.number, courier: input.courier, tracking: input.tracking }, dedupeKey: `order.shipped:${order.id}` };
      await this.d.transitions.move(tx, rc, {
        order, from: "production", to: "shipped", event: "order.shipped",
        data: { courier: input.courier, tracking: input.tracking, notifyCustomer: input.notifyCustomer },
        audit: { courier: input.courier, notifyCustomer: input.notifyCustomer },
        messages: input.notifyCustomer ? [notice] : [],
      });
      await this.d.retention.markForDeletion(tx, rc, { ownerRef: order.id, after: new Date(shippedAt.getTime() + retentionDays * DAY_MS) });
    });
    return { orderId: order.id, number: order.number, stage: "shipped" };
  }

  private async checkReady(orderId: string, courier: string): Promise<void> {
    const couriers = await this.d.settings.couriers(this.d.db);
    if (!couriers.includes(courier)) throw new ValidationError(undefined, { courier: ["Choose one of the couriers in the list."] });
    const done = new Set((await this.d.orders.productionChecks(this.d.db, orderId)).map((check) => check.step));
    if (!PRODUCTION_STEPS.every((step) => done.has(step))) {
      throw new ValidationError("Tick every production step before shipping.", { _form: ["Tick every production step before shipping."] });
    }
  }
}
