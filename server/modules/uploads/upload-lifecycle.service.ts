import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { ObjectStore } from "@/server/adapters/storage/types";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { ForbiddenError, ValidationError } from "@/server/lib/errors";
import { SLIP_TTL_MS } from "./domain/upload-policy";
import type { UploadRecord, UploadRepository } from "./ports";

export interface UploadLifecycleDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly storage: ObjectStore;
  readonly uploads: UploadRepository;
}

const MAX_PURGE_BATCH = 500;

/** Server-side steps after an upload: attaching it to an order, and retention. Not exposed to browsers. */
export class UploadLifecycleService {
  constructor(private readonly d: UploadLifecycleDeps) {}

  /**
   * Checkout (prompt 07): moves the cart's verified photos (purpose `photo` only) to the new order, inside its transaction.
   * @throws ValidationError when any upload is pending, rejected, deleted, due for deletion or from another cart.
   */
  async attachToOrder(tx: Tx, rc: RequestContext, input: { readonly uploadIds: readonly string[]; readonly orderId: string; readonly cartId: string }): Promise<void> {
    const ids = [...new Set(input.uploadIds)];
    const now = this.d.clock.now();
    const found = await this.d.uploads.findMany(tx, ids);
    const usable = (u: UploadRecord): boolean => u.purpose === "photo" && u.status === "verified" && u.ownerType === "cart" && u.ownerRef === input.cartId && (u.deleteAfter === null || u.deleteAfter > now);
    if (found.length !== ids.length || !found.every(usable)) throw new ValidationError("Some photos are no longer available. Please upload them again.");
    const moved = await this.d.uploads.reassign(tx, ids, { type: "cart", ref: input.cartId }, { type: "order", ref: input.orderId });
    if (moved !== ids.length) throw new ValidationError("Some photos are no longer available. Please upload them again.");
    await this.d.audit.record(tx, rc, { action: "media.attached", entityType: "order", entityId: input.orderId, details: { uploads: ids.length } });
  }

  /** Retention (prompt 12): schedules an owner's (an order's) photos and proofs for deletion after `after`. Bank slips stay a year. */
  async markForDeletion(tx: Tx, rc: RequestContext, input: { readonly ownerRef: string; readonly after: Date }): Promise<number> {
    const scheduled = await this.d.uploads.scheduleDeletion(tx, input.ownerRef, input.after, new Date(this.d.clock.now().getTime() + SLIP_TTL_MS));
    await this.d.audit.record(tx, rc, { action: "media.deletion_scheduled", entityType: "upload_owner", entityId: input.ownerRef, details: { uploads: scheduled, after: input.after.toISOString() } });
    return scheduled;
  }

  /**
   * Account deletion (prompt 12, outbox `customer.deleted`): every file the customer still owns is
   * due now; the next purge deletes it. Order files follow their order's own schedule. System only.
   * @throws ForbiddenError for any other actor.
   */
  async scheduleCustomerFiles(rc: RequestContext, customerId: string): Promise<number> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    return this.d.tx.run((tx) => this.markForDeletion(tx, rc, { ownerRef: customerId, after: this.d.clock.now() }));
  }

  /**
   * Retention job (prompt 12): deletes up to `limit` files whose `delete_after` has passed (object
   * and thumbnail, in both buckets), then marks them deleted. System actor only.
   * @throws ForbiddenError for any other actor.
   */
  async purgeDue(rc: RequestContext, limit: number): Promise<{ readonly purged: number }> {
    if (rc.actor.type !== "system") throw new ForbiddenError();
    const due = await this.d.uploads.due(this.d.db, this.d.clock.now(), Math.min(Math.max(1, Math.trunc(limit)), MAX_PURGE_BATCH));
    let purged = 0;
    for (const upload of due) {
      await this.deleteObjects(upload);
      const done = await this.d.tx.run(async (tx) => {
        if (!(await this.d.uploads.markDeleted(tx, upload.id))) return false;
        await this.d.audit.record(tx, rc, { action: "media.purged", entityType: "upload", entityId: upload.id, details: { purpose: upload.purpose, status: upload.status } });
        return true;
      });
      if (done) purged++;
    }
    return { purged };
  }

  /** Deletes are idempotent, so both buckets are cleared whatever stage the upload reached. */
  private async deleteObjects(upload: UploadRecord): Promise<void> {
    const keys = [upload.key, upload.thumbKey].filter((k): k is string => k !== null);
    await Promise.all(keys.flatMap((key) => [this.d.storage.delete({ bucket: "private", key }), this.d.storage.delete({ bucket: "public", key })]));
  }
}
