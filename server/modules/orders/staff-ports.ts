import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { DownloadUrlDto } from "@/shared/schemas/uploads";
import type { OrderStage, ProductionStep } from "@/shared/schemas/orders";
import type { OrderCursor } from "./domain/order-cursor";
import type { OrderSearch } from "./domain/order-search";

// Ports for the staff side of orders (prompt 09). The repository is this module's; the others
// are implemented by uploads, settings and auth and handed in by the composition root.

export interface StaffOrderRecord {
  readonly id: string;
  readonly number: string;
  readonly customerId: string;
  readonly stage: OrderStage;
  readonly paymentMethod: "card" | "bank";
  readonly paymentStatus: string;
  readonly subtotalCents: number;
  readonly addonsCents: number;
  readonly shippingCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly contactName: string;
  readonly contactEmail: string;
  readonly phone: string;
  readonly address: string;
  readonly apartment: string | null;
  readonly city: string;
  readonly district: string;
  readonly postalCode: string | null;
  readonly occasion: string | null;
  readonly neededBy: string | null;
  readonly giftMessage: string | null;
  readonly proofChannel: "whatsapp" | "email";
  readonly cancelledReason: string | null;
  readonly needsReview: boolean;
  readonly createdAt: Date;
  readonly shippedAt: Date | null;
  readonly itemCount: number;
  readonly photoCount: number;
  /** Every item is ready-made wall art: nothing to design or approve. */
  readonly wallArtOnly: boolean;
}

export interface StaffOrderItemRecord {
  readonly id: string;
  readonly productName: string;
  readonly kind: "personalised" | "wall_art";
  readonly sizeLabel: string;
  readonly sizeDims: string;
  readonly colourName: string | null;
  /** Null when the product offered no frame types (and on older orders). */
  readonly frameTypeName: string | null;
  readonly qty: number;
  readonly unitPriceCents: number;
  readonly personalisation: Readonly<Record<string, string>>;
  readonly instructions: string | null;
  /** In slot order. */
  readonly photos: readonly { readonly uploadId: string; readonly slot: number }[];
}

export interface OrderEventRecord {
  readonly id: string;
  readonly type: string;
  readonly actorType: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly createdAt: Date;
}

export interface OrderListFilter {
  readonly stage: OrderStage;
  readonly search: OrderSearch | null;
  readonly neededBefore: string | null;
  readonly cursor: OrderCursor | null;
  /** Rows to return; the repository fetches one more to tell whether another page exists. */
  readonly limit: number;
}

export interface NewOrderEvent {
  readonly id: string;
  readonly orderId: string;
  readonly type: string;
  readonly rc: RequestContext;
  readonly data: Readonly<Record<string, unknown>>;
  readonly now: Date;
}

/** Reads for the board, the order view, the overview and the export. */
export interface StaffOrderReader {
  /** Sorted by needed-by (no date last), created, id; `limit + 1` rows after the cursor. */
  list(db: DbOrTx, filter: OrderListFilter): Promise<StaffOrderRecord[]>;
  countByStage(db: DbOrTx, filter: Pick<OrderListFilter, "search" | "neededBefore">): Promise<Map<OrderStage, number>>;
  findById(db: DbOrTx, orderId: string): Promise<StaffOrderRecord | null>;
  /** In the order they were added (item 1, 2, …). */
  items(db: DbOrTx, orderId: string): Promise<StaffOrderItemRecord[]>;
  addOns(db: DbOrTx, orderId: string): Promise<{ readonly name: string; readonly priceCents: number }[]>;
  productionChecks(db: DbOrTx, orderId: string): Promise<{ readonly step: ProductionStep; readonly doneAt: Date }[]>;
  shipment(db: DbOrTx, orderId: string): Promise<{ readonly courier: string; readonly tracking: string; readonly shippedAt: Date } | null>;
  /** Oldest first. */
  events(db: DbOrTx, orderId: string): Promise<OrderEventRecord[]>;
  /** Orders in `stages` with a needed-by date, soonest first. */
  deadlines(db: DbOrTx, stages: readonly OrderStage[], limit: number): Promise<StaffOrderRecord[]>;
  /** Orders created in [from, to), oldest first. */
  createdBetween(db: DbOrTx, from: Date, to: Date): Promise<StaffOrderRecord[]>;
}

/** Writes. Every stage change is a conditional UPDATE: false when the order wasn't in `from`. */
export interface StaffOrderWriter {
  changeStage(tx: Tx, change: { readonly orderId: string; readonly from: OrderStage; readonly to: OrderStage; readonly now: Date; readonly cancelledReason?: string }): Promise<boolean>;
  addEvent(tx: Tx, event: NewOrderEvent): Promise<void>;
  /** Marks a step done (idempotent) or not done. Returns whether anything changed. */
  setProductionCheck(tx: Tx, check: { readonly id: string; readonly orderId: string; readonly step: ProductionStep; readonly done: boolean; readonly adminId: string; readonly now: Date }): Promise<boolean>;
  /** False when the order already has a shipment. */
  insertShipment(tx: Tx, shipment: { readonly id: string; readonly orderId: string; readonly courier: string; readonly tracking: string; readonly shippedAt: Date; readonly shippedBy: string }): Promise<boolean>;
}

/** Signed links to order files (the uploads module's MediaAccessService). */
export interface OrderMediaLinks {
  getDownloadUrl(rc: RequestContext, raw: unknown): Promise<DownloadUrlDto>;
}

/** Retention for an order's files (the uploads module's UploadLifecycleService). */
export interface OrderMediaRetention {
  markForDeletion(tx: Tx, rc: RequestContext, input: { readonly ownerRef: string; readonly after: Date }): Promise<number>;
}

/** Business settings the workflow reads. Implemented by the settings module. */
export interface OrderSettingsSource {
  couriers(db: DbOrTx): Promise<readonly string[]>;
  /** Days after shipping before an order's photos and proofs are deleted. */
  photoRetentionDays(db: DbOrTx): Promise<number>;
  /** The courier's tracking page for a number, or null when none is configured. */
  trackingUrl(db: DbOrTx, courier: string, tracking: string): Promise<string | null>;
}

/** Staff authorization (the auth module's AdminGuard). 401 without a session, 403 for the wrong role. */
export interface OrderStaffGuard {
  requireRole(rc: RequestContext, ...roles: readonly AdminRole[]): Promise<{ readonly id: string; readonly role: AdminRole }>;
}

/**
 * Marks the order's current proof as decided when staff record the customer's answer (prompt 10).
 * Implemented by the proofs module; a no-op when the order has no pending proof.
 */
export interface ProofDecisionRecorder {
  recordStaffDecision(tx: Tx, rc: RequestContext, input: { readonly orderId: string; readonly decision: "approved" | "changes_requested"; readonly note: string }): Promise<void>;
}

/** Signed links to an order's own files for its customer (the uploads module's `ProofMediaService`). */
export interface CustomerOrderFiles {
  signOrderFile(input: { readonly uploadId: string; readonly orderId: string; readonly variant: "original" | "thumb" }): Promise<string | null>;
}
