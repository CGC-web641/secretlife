import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import type { UploadOwnerInput, UploadPurpose } from "@/shared/schemas/uploads";
import { PURPOSE_RULES, type PurposeRule } from "./domain/purpose-rules";
import type { CartSession, OrderAccess, Owner, StaffGuard, UploadRecord } from "./ports";

export interface UploadOwnershipDeps {
  readonly db: DbOrTx;
  readonly guard: StaffGuard;
  readonly orders: OrderAccess;
}

/**
 * Who may upload a file for a purpose, and who may finish an upload. Customer files belong to
 * the visitor's cart or to their own order (an order of another customer is 404, never 403);
 * staff files need the purpose's roles.
 */
export class UploadOwnership {
  constructor(private readonly d: UploadOwnershipDeps) {}

  /**
   * Resolves the owner the browser named into the stored owner, authorizing the actor first.
   * @throws UnauthorizedError, ForbiddenError, NotFoundError (another customer's order), ValidationError (wrong owner kind).
   */
  async ownerForRequest(rc: RequestContext, purpose: UploadPurpose, owner: UploadOwnerInput, cart: CartSession): Promise<Owner> {
    const rule = PURPOSE_RULES[purpose];
    if (rule.staffRoles) await this.d.guard.requireRole(rc, ...rule.staffRoles);
    if (!rule.owners.includes(owner.type)) throw new ValidationError("This file can't be attached there.");
    if (owner.type === "cart") return { type: "cart", ref: cart.ensure() };
    if (owner.type === "order") {
      await this.requireOrderAccess(rc, rule, owner.orderId);
      return { type: "order", ref: owner.orderId };
    }
    return { type: "admin", ref: this.adminId(rc) };
  }

  /** Only the uploader may finish an upload. @throws UnauthorizedError, ForbiddenError. */
  async assertCanComplete(rc: RequestContext, upload: UploadRecord, cart: CartSession): Promise<void> {
    const rule = PURPOSE_RULES[upload.purpose];
    if (rule.staffRoles) await this.d.guard.requireRole(rc, ...rule.staffRoles);
    if (upload.ownerType === "cart") {
      if (cart.id !== upload.ownerRef) throw new ForbiddenError();
      return;
    }
    if (upload.ownerType === "order") {
      await this.requireOrderAccess(rc, rule, upload.ownerRef).catch((error: unknown) => {
        throw error instanceof NotFoundError ? new ForbiddenError() : error;
      });
      return;
    }
    if (this.adminId(rc) !== upload.ownerRef) throw new ForbiddenError();
  }

  /** Staff may use any order that exists; a customer only their own. */
  private async requireOrderAccess(rc: RequestContext, rule: PurposeRule, orderId: string): Promise<void> {
    if (!rule.staffRoles && rc.actor.type !== "customer") throw new UnauthorizedError();
    const order = await this.d.orders.orderOwner(this.d.db, orderId);
    if (!order) throw new NotFoundError();
    if (rc.actor.type === "customer" && order.customerId !== rc.actor.id) throw new NotFoundError();
  }

  private adminId(rc: RequestContext): string {
    if (rc.actor.type !== "admin") throw new UnauthorizedError();
    return rc.actor.id;
  }
}
