import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { UploadPurpose } from "@/shared/schemas/uploads";

export type UploadStatus = "pending" | "verified" | "rejected" | "deleted";
export type OwnerType = "cart" | "order" | "customer" | "admin";

export interface UploadRecord {
  readonly id: string;
  readonly key: string;
  readonly purpose: UploadPurpose;
  readonly status: UploadStatus;
  readonly declaredType: string;
  readonly declaredBytes: number;
  readonly mime: string | null;
  readonly bytes: number | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly sha256: string | null;
  readonly thumbKey: string | null;
  readonly originalName: string | null;
  readonly ownerType: OwnerType;
  readonly ownerRef: string;
  readonly rejectReason: string | null;
  readonly deleteAfter: Date | null;
  readonly createdAt: Date;
  readonly verifiedAt: Date | null;
}

export interface VerifiedFields {
  readonly mime: string;
  readonly bytes: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly sha256: string;
  readonly thumbKey: string | null;
  readonly verifiedAt: Date;
  /** When the file may be deleted; null until something schedules it. */
  readonly deleteAfter: Date | null;
}

export interface Owner {
  readonly type: OwnerType;
  readonly ref: string;
}

/** The `uploads` table. Writes change one row's status only when it is still in the expected state. */
export interface UploadRepository {
  insert(tx: Tx, record: UploadRecord): Promise<void>;
  find(db: DbOrTx, id: string): Promise<UploadRecord | null>;
  findMany(db: DbOrTx, ids: readonly string[]): Promise<UploadRecord[]>;
  /** Pending and verified uploads of one purpose for an owner (the quota). */
  countLive(db: DbOrTx, owner: Owner, purpose: UploadPurpose): Promise<number>;
  /** pending → verified. False when the row was no longer pending. */
  markVerified(tx: Tx, id: string, fields: VerifiedFields): Promise<boolean>;
  /** pending → rejected. False when the row was no longer pending. */
  markRejected(tx: Tx, id: string, reason: string): Promise<boolean>;
  /** Moves verified uploads from one owner to another and unschedules their deletion; returns how many moved. */
  reassign(tx: Tx, ids: readonly string[], from: Owner, to: Owner): Promise<number>;
  /** Schedules an owner's not-yet-deleted uploads for deletion: bank slips at `slipsAfter`, the rest at `after`. Returns how many. */
  scheduleDeletion(tx: Tx, ownerRef: string, after: Date, slipsAfter: Date): Promise<number>;
  /** Moves the deletion date of a cart's verified photos that aren't due yet. Returns how many. */
  rescheduleCartPhotos(tx: Tx, cartId: string, ids: readonly string[], when: { readonly now: Date; readonly after: Date }): Promise<number>;
  /** Uploads whose `delete_after` has passed, oldest first. */
  due(db: DbOrTx, now: Date, limit: number): Promise<UploadRecord[]>;
  /** Any status but deleted → deleted. False when it was already deleted. */
  markDeleted(tx: Tx, id: string): Promise<boolean>;
}

/** Orders, as the uploads module needs them. Implemented by the orders module. */
export interface OrderAccess {
  /** The order's customer and number, or null when there's no such order. */
  orderOwner(db: DbOrTx, orderId: string): Promise<{ readonly customerId: string; readonly number: string } | null>;
  /** Where a photo sits in its order (1-based item and slot), for the download file name. */
  photoPlacement(db: DbOrTx, uploadId: string): Promise<{ readonly orderNumber: string; readonly item: number; readonly slot: number } | null>;
}

/** The owner's `upload_limits` setting (raw JSON, parsed by the policy). Implemented by the settings module. */
export interface UploadLimitsSource {
  uploadLimits(db: DbOrTx): Promise<unknown>;
}

/** Staff authorization (the auth module's AdminGuard satisfies it). */
export interface StaffGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<unknown>;
}

export { NO_CART, type CartSession } from "@/server/domain/cart-session";
