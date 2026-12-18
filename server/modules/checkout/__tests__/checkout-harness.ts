import { asc, eq } from "drizzle-orm";
import type { HumanVerifier } from "@/server/adapters/human-check/types";
import type { Db } from "@/server/db/client";
import { addOns, auditLog, orderAddOns, orderEvents, orderItemPhotos, orderItems, orders, outbox, settings, uploads } from "@/server/db/schema";
import type { CartSession } from "@/server/domain/cart-session";
import type { CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { CURRENT_TERMS } from "@/shared/legal/terms-versions";
import type { CreateOrderInput } from "@/shared/schemas/checkout";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";

/** A cart session with a fixed id (the HTTP edge reads it from the signed cookie). */
export function cartSession(id: string | null): CartSession {
  return { id, ensure: () => id ?? "new-cart" };
}

export interface CheckoutHarness {
  readonly c: TestContainer;
  readonly f: Factories;
  readonly customerId: string;
  /** The signed-in, verified customer. */
  readonly rc: RequestContext;
  readonly cartId: string;
  readonly cart: CartSession;
  /** A personalised product (1 photo slot, `names` required) and its size and colour. */
  product(overrides?: Parameters<Factories["makeProduct"]>[0]): ReturnType<Factories["makeProduct"]>;
  /** A verified photo in the cart (or in `cartId`). */
  photo(overrides?: Parameters<Factories["makeUpload"]>[0]): Promise<string>;
  addOn(code: string, priceCents: number, active?: boolean): Promise<string>;
  setting(key: string, value: unknown): Promise<void>;
  /** A valid order input for one line of `item`, with overrides on top. */
  input(lines: readonly CreateOrderInput["items"][number][], overrides?: Partial<CreateOrderInput>): CreateOrderInput;
  /** One line of a fresh product with its photo uploaded. */
  line(options?: { readonly qty?: number; readonly priceCents?: number }): Promise<OrderLine>;
  orders(): Promise<(typeof orders.$inferSelect)[]>;
  items(orderId: string): Promise<(typeof orderItems.$inferSelect)[]>;
  photos(orderItemId: string): Promise<(typeof orderItemPhotos.$inferSelect)[]>;
  addOnRows(orderId: string): Promise<(typeof orderAddOns.$inferSelect)[]>;
  events(): Promise<(typeof orderEvents.$inferSelect)[]>;
  audit(action: string): Promise<(typeof auditLog.$inferSelect)[]>;
  outbox(type: string): Promise<(typeof outbox.$inferSelect)[]>;
  upload(id: string): Promise<typeof uploads.$inferSelect | undefined>;
  /** Another verified customer's request context. */
  otherCustomer(): Promise<RequestContext>;
}

export type OrderLine = CreateOrderInput["items"][number] & { photoUploadIds: string[] };

let keyCounter = 0;
/** A distinct, valid v4 UUID per call (idempotency keys). */
export const newKey = (): string => `00000000-0000-4000-8000-${String(++keyCounter).padStart(12, "0")}`;

export async function createCheckoutHarness(db: Db, options: { readonly human?: HumanVerifier; readonly seed?: number; readonly cardPaymentsEnabled?: boolean } = {}): Promise<CheckoutHarness> {
  const c = createTestContainer(db, { ...(options.human ? { human: options.human } : {}), ...(options.seed ? { seed: options.seed } : {}), ...(options.cardPaymentsEnabled === undefined ? {} : { cardPaymentsEnabled: options.cardPaymentsEnabled }) });
  const f = createFactories({ db, random: c.ports.random, clock: c.ports.clock });
  const customer = await f.makeCustomer();
  const rc = testRequestContext({ type: "customer", id: customer.id as CustomerId, verified: true });
  const cartId = "cart-abcdefghijklmnop";
  const now = () => c.ports.clock.now();

  const photo: CheckoutHarness["photo"] = async (overrides = {}) =>
    (await f.makeUpload({ ownerType: "cart", ownerRef: cartId, purpose: "photo", ...overrides })).id;

  const product: CheckoutHarness["product"] = (overrides = {}) => f.makeProduct({ photoSlots: 1, textFields: ["names"], ...overrides });

  return {
    c, f, customerId: customer.id, rc, cartId, cart: cartSession(cartId), product, photo,
    async addOn(code, priceCents, active = true) {
      const id = c.ports.random.uuid();
      await db.insert(addOns).values({ id, code, name: `Extra ${code}`, description: "An extra.", priceCents, active, sort: 0, createdAt: now(), updatedAt: now() });
      return id;
    },
    async setting(key, value) {
      await db.insert(settings).values({ key, value, updatedAt: now() }).onConflictDoUpdate({ target: settings.key, set: { value } });
    },
    input(lines, overrides = {}) {
      return {
        idempotencyKey: newKey(), items: [...lines], addOnCodes: [], contactName: "Nimali Perera", phone: "077 123 4567",
        address: "45/2, Temple Road", apartment: "", city: "Nugegoda", district: "Colombo", postalCode: "10250", saveAddress: false,
        occasion: "Birthday", neededBy: "", giftMessage: "", proofChannel: "whatsapp", paymentMethod: "bank",
        termsVersion: CURRENT_TERMS.version, acceptTerms: true, ...overrides,
      };
    },
    async line(opts = {}) {
      const { product: p, size, colour } = await product(opts.priceCents ? { priceCents: opts.priceCents } : {});
      return { productId: p.id, sizeId: size.id, colourId: colour.id, qty: opts.qty ?? 1, photoUploadIds: [await photo()], personalisation: { names: "Nimali & Kasun" } };
    },
    orders: () => db.select().from(orders).orderBy(asc(orders.createdAt)),
    items: (orderId) => db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.createdAt)),
    photos: (orderItemId) => db.select().from(orderItemPhotos).where(eq(orderItemPhotos.orderItemId, orderItemId)).orderBy(asc(orderItemPhotos.slot)),
    addOnRows: (orderId) => db.select().from(orderAddOns).where(eq(orderAddOns.orderId, orderId)),
    events: () => db.select().from(orderEvents),
    audit: (action) => db.select().from(auditLog).where(eq(auditLog.action, action)),
    outbox: (type) => db.select().from(outbox).where(eq(outbox.type, type)),
    upload: async (id) => (await db.select().from(uploads).where(eq(uploads.id, id)))[0],
    async otherCustomer() {
      const other = await f.makeCustomer();
      return testRequestContext({ type: "customer", id: other.id as CustomerId, verified: true }, { ip: "198.51.100.7" });
    },
  };
}
