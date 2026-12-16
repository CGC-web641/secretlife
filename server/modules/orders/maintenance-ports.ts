import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { OrderStage } from "./ports";

// Ports for the scheduled work on orders (prompt 12): address retention, review requests and
// the deadline digest.

/** What an anonymised address line reads (the same word account deletion uses). */
export const ADDRESS_REMOVED = "Removed";

export interface OrderRef {
  readonly id: string;
  readonly number: string;
}

export interface DeadlineOrder extends OrderRef {
  /** YYYY-MM-DD. */
  readonly neededBy: string;
  readonly stage: OrderStage;
}

/** Order reads and writes used only by the jobs. */
export interface OrderMaintenanceRepository {
  /** Shipped orders shipped before `cutoff` whose street address is still stored, oldest first. */
  shippedWithAddressBefore(db: DbOrTx, cutoff: Date, limit: number): Promise<OrderRef[]>;
  /** Street address, apartment and postal code → removed (city and district stay). False when already done. */
  anonymiseAddress(tx: Tx, orderId: string, now: Date): Promise<boolean>;
  /**
   * Shipped orders whose shipment is in [from, to), not yet asked for a review (no
   * `order.review_requested` event) and whose customer account still exists, oldest first.
   */
  dueForReviewRequest(db: DbOrTx, window: { readonly from: Date; readonly to: Date; readonly limit: number }): Promise<OrderRef[]>;
  /** Orders in `stages` with `needed_by` on or before `until` (YYYY-MM-DD), soonest first. */
  upcomingDeadlines(db: DbOrTx, options: { readonly until: string; readonly stages: readonly OrderStage[]; readonly limit: number }): Promise<DeadlineOrder[]>;
}

/** The settings module: whether review requests are switched on (a Google review link is set). */
export interface ReviewLinkSource {
  reviewLinkConfigured(db: DbOrTx): Promise<boolean>;
}
