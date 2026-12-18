import { asc, eq } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { auditLog, orderItemPhotos, orderItems, settings, uploads } from "@/server/db/schema";
import type { CartSession } from "@/server/domain/cart-session";
import type { AdminUserId, CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import type { RequestUploadInput } from "@/shared/schemas/uploads";
import { fileStart } from "@/tests/fixtures/images";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";

export const NOW = "2026-12-12T08:00:00.000Z";
export const HOUR_MS = 60 * 60 * 1000;

/** A cart session that remembers the id it created, like the cookie would. */
export class TestCart implements CartSession {
  private created: string | null = null;
  constructor(private readonly given: string | null = null, private readonly mint: () => string = () => crypto.randomUUID()) {}
  get id(): string | null {
    return this.given ?? this.created;
  }
  ensure(): string {
    return this.given ?? (this.created ??= this.mint());
  }
}

export interface UploadsHarness {
  readonly c: TestContainer;
  readonly f: Factories;
  readonly owner: RequestContext;
  readonly designer: RequestContext;
  readonly visitor: RequestContext;
  readonly system: RequestContext;
  /** A signed-in customer and an order of theirs. */
  customer(): Promise<{ readonly rc: RequestContext; readonly id: string; readonly orderId: string; readonly orderNumber: string }>;
  /** Asks for a signed URL; defaults: a 4 KiB JPEG photo for the cart. */
  request(rc: RequestContext, cart: CartSession, input?: Partial<RequestUploadInput>): Promise<string>;
  /** What the browser's PUT does: stores bytes at the upload's key in the private bucket. */
  put(uploadId: string, bytes: Uint8Array): Promise<void>;
  /** request + put: a pending upload whose object is in place. */
  pending(rc: RequestContext, cart: CartSession, bytes?: Uint8Array, input?: Partial<RequestUploadInput>): Promise<string>;
  row(uploadId: string): Promise<typeof uploads.$inferSelect>;
  /** Stored object bytes, or undefined. */
  object(bucket: "private" | "public", key: string): Uint8Array | undefined;
  setLimits(value: unknown): Promise<void>;
  auditRows(): Promise<{ action: string; entityId: string | null; details: unknown }[]>;
  /** Places an upload in an order's item (1-based item index) and slot. */
  placePhoto(orderId: string, item: number, slot: number, uploadId: string): Promise<void>;
}

export async function createUploadsHarness(db: Db): Promise<UploadsHarness> {
  const c = createTestContainer(db, { now: NOW });
  const f = createFactories({ db, random: c.ports.random, clock: c.ports.clock });
  const admin = async (role: "owner" | "designer"): Promise<RequestContext> => {
    const row = await f.makeAdmin({ role });
    return testRequestContext({ type: "admin", id: row.id as AdminUserId, role });
  };

  const h: UploadsHarness = {
    c, f,
    owner: await admin("owner"),
    designer: await admin("designer"),
    visitor: testRequestContext(),
    system: testRequestContext({ type: "system", job: "retention" }),
    customer: async () => {
      const customer = await f.makeCustomer();
      const order = await f.makeOrder({ customer });
      return { rc: testRequestContext({ type: "customer", id: customer.id as CustomerId, verified: true }), id: customer.id, orderId: order.id, orderNumber: order.number };
    },
    request: async (rc, cart, input = {}) => {
      const signed = await c.uploads.requests.requestUpload(rc, {
        purpose: "photo", contentType: "image/jpeg", contentLength: 4096, originalName: "IMG_0001.jpg", owner: { type: "cart" }, ...input,
      }, cart);
      return signed.uploadId;
    },
    put: async (uploadId, bytes) => {
      const row = await h.row(uploadId);
      await c.ports.storage.put({ bucket: "private", key: row.key }, bytes, { contentType: row.declaredType });
    },
    pending: async (rc, cart, bytes = fileStart("jpeg"), input = {}) => {
      const id = await h.request(rc, cart, { contentLength: bytes.byteLength, ...input });
      await h.put(id, bytes);
      return id;
    },
    row: async (uploadId) => {
      const [row] = await db.select().from(uploads).where(eq(uploads.id, uploadId));
      if (!row) throw new Error(`no upload ${uploadId}`);
      return row;
    },
    object: (bucket, key) => c.ports.storage.objects.get(`${bucket}/${key}`)?.body,
    setLimits: async (value) => {
      await db.insert(settings).values({ key: "upload_limits", value, updatedAt: c.ports.clock.now() });
    },
    auditRows: async () =>
      db.select({ action: auditLog.action, entityId: auditLog.entityId, details: auditLog.details }).from(auditLog).orderBy(asc(auditLog.occurredAt)),
    placePhoto: async (orderId, item, slot, uploadId) => {
      const items = await db.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.createdAt), asc(orderItems.id));
      const target = items[item - 1];
      if (!target) throw new Error(`order has no item ${item}`);
      await db.insert(orderItemPhotos).values({ id: crypto.randomUUID(), orderItemId: target.id, slot, uploadId });
    },
  };
  return h;
}
