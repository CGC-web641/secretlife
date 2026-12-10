import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Db } from "@/server/db/client";
import {
  adminUsers,
  categories,
  customerAddresses,
  customers,
  emailOtps,
  frameColours,
  frameSizes,
  orderItems,
  orders,
  paymentAttempts,
  productColours,
  products,
  productSizes,
  proofs,
  uploads,
} from "@/server/db/schema";

/**
 * Test data builders. Each `makeX(overrides)` inserts one valid row (plus whatever it needs)
 * and returns the inserted row. Ids and times come from the seeded Random and FakeClock, so a
 * test that uses the same seed gets the same data.
 *
 * Pattern for new factories: take `Partial<typeof table.$inferInsert>` overrides, build sensible
 * defaults with `next(...)` for anything unique, insert with `.returning()`, return the row.
 */
export type Factories = ReturnType<typeof createFactories>;

type Insert<T extends { $inferInsert: unknown }> = Partial<T["$inferInsert"]>;
type Row<T extends { $inferSelect: unknown }> = T["$inferSelect"];

const PASSWORD_HASH = "$argon2id$v=19$m=19456,t=2,p=1$test-only$test-only";

export function createFactories(deps: { readonly db: Db; readonly random: Random; readonly clock: Clock }) {
  const { db, random, clock } = deps;
  const hex = (bytes: number): string => Array.from(random.bytes(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
  const hex64 = (): string => hex(32);
  // A per-instance tag keeps unique values (emails, slugs) apart when a test uses two factory sets.
  const tag = hex(3);
  let counter = 0;
  const next = (prefix: string): string => `${prefix}${tag}-${++counter}`;
  const now = (): Date => clock.now();

  async function first<T>(rows: T[]): Promise<T> {
    const [row] = rows;
    if (row === undefined) throw new Error("factory insert returned no row");
    return row;
  }

  async function makeAdmin(overrides: Insert<typeof adminUsers> = {}): Promise<Row<typeof adminUsers>> {
    return first(
      await db
        .insert(adminUsers)
        .values({
          id: random.uuid(),
          email: `${next("staff")}@secretlife.test`,
          name: "Staff Member",
          role: "designer",
          status: "active",
          passwordHash: PASSWORD_HASH,
          createdAt: now(),
          updatedAt: now(),
          ...overrides,
        })
        .returning(),
    );
  }

  async function makeCustomer(
    options: { readonly verified?: boolean; readonly addresses?: number } & Insert<typeof customers> = {},
  ): Promise<Row<typeof customers>> {
    const { verified = true, addresses = 1, ...overrides } = options;
    const customer = await first(
      await db
        .insert(customers)
        .values({
          id: random.uuid(),
          email: `${next("customer")}@example.test`,
          emailVerifiedAt: verified ? now() : null,
          fullName: "Test Customer",
          passwordHash: PASSWORD_HASH,
          termsVersion: "2026-12-01",
          termsAcceptedAt: now(),
          privacyVersion: "2026-12-01",
          createdAt: now(),
          updatedAt: now(),
          ...overrides,
        })
        .returning(),
    );
    for (let i = 0; i < addresses; i++) {
      await db.insert(customerAddresses).values({
        id: random.uuid(),
        customerId: customer.id,
        label: i === 0 ? "Home" : `Other ${i}`,
        recipientName: customer.fullName,
        line1: `${i + 1}, Temple Road`,
        city: "Nugegoda",
        district: "Colombo",
        postalCode: "10250",
        isDefault: i === 0,
        createdAt: now(),
        updatedAt: now(),
      });
    }
    return customer;
  }

  async function makeOtp(overrides: Insert<typeof emailOtps> = {}): Promise<Row<typeof emailOtps>> {
    return first(
      await db
        .insert(emailOtps)
        .values({
          id: random.uuid(),
          email: `${next("otp")}@example.test`,
          purpose: "verify_email",
          codeHash: hex64(),
          expiresAt: new Date(now().getTime() + 10 * 60_000),
          createdAt: now(),
          ...overrides,
        })
        .returning(),
    );
  }

  async function makeCategory(overrides: Insert<typeof categories> = {}): Promise<Row<typeof categories>> {
    return first(
      await db
        .insert(categories)
        .values({
          id: random.uuid(),
          slug: next("category-"),
          name: "Birthday",
          type: "occasion",
          description: "Frames for birthdays.",
          createdAt: now(),
          updatedAt: now(),
          ...overrides,
        })
        .returning(),
    );
  }

  async function makeUpload(overrides: Insert<typeof uploads> = {}): Promise<Row<typeof uploads>> {
    return first(
      await db
        .insert(uploads)
        .values({
          id: random.uuid(),
          key: `test/${next("upload-")}.jpg`,
          purpose: "photo",
          status: "verified",
          declaredType: "image/jpeg",
          declaredBytes: 120_000,
          mime: "image/jpeg",
          bytes: 110_000,
          width: 1600,
          height: 1200,
          sha256: hex64(),
          ownerType: "order",
          ownerRef: random.uuid(),
          createdAt: now(),
          verifiedAt: now(),
          ...overrides,
        })
        .returning(),
    );
  }

  /** A product with one size (priced) and one colour attached. */
  async function makeProduct(
    overrides: Insert<typeof products> & { readonly priceCents?: number } = {},
  ): Promise<{ product: Row<typeof products>; size: Row<typeof frameSizes>; colour: Row<typeof frameColours> }> {
    const { priceCents = 549_000, ...productOverrides } = overrides;
    const size = await first(
      await db
        .insert(frameSizes)
        .values({ id: random.uuid(), label: next("Size "), widthIn: "12.00", heightIn: "16.00", basePriceCents: priceCents, createdAt: now(), updatedAt: now() })
        .returning(),
    );
    const colour = await first(
      await db
        .insert(frameColours)
        .values({ id: random.uuid(), name: next("Colour "), hex: "#1d1d1d", createdAt: now(), updatedAt: now() })
        .returning(),
    );
    const product = await first(
      await db
        .insert(products)
        .values({
          id: random.uuid(),
          slug: next("product-"),
          name: "Classic Photo Frame",
          kind: "personalised",
          description: "A personalised frame.",
          photoSlots: 1,
          textFields: ["names"],
          status: "active",
          createdAt: now(),
          updatedAt: now(),
          ...productOverrides,
        })
        .returning(),
    );
    await db.insert(productSizes).values({ productId: product.id, sizeId: size.id, priceCents });
    await db.insert(productColours).values({ productId: product.id, colourId: colour.id });
    return { product, size, colour };
  }

  async function makeOrder(
    options: {
      readonly customer?: Row<typeof customers>;
      readonly stage?: Row<typeof orders>["stage"];
      readonly paymentStatus?: Row<typeof orders>["paymentStatus"];
      readonly method?: Row<typeof orders>["paymentMethod"];
      readonly items?: number;
    } & Insert<typeof orders> = {},
  ): Promise<Row<typeof orders>> {
    const { customer: given, stage = "new", paymentStatus = "paid", method = "card", items = 1, ...overrides } = options;
    const customer = given ?? (await makeCustomer());
    const { product, size, colour } = await makeProduct();
    const unitPriceCents = 549_000;
    const subtotalCents = unitPriceCents * items;
    const order = await first(
      await db
        .insert(orders)
        .values({
          id: random.uuid(),
          customerId: customer.id,
          idempotencyKey: random.uuid(),
          paymentMethod: method,
          paymentStatus,
          stage,
          subtotalCents,
          addonsCents: 0,
          shippingCents: 40_000,
          totalCents: subtotalCents + 40_000,
          contactName: customer.fullName,
          contactEmail: customer.email,
          phone: "+94771234567",
          address: "45/2, Temple Road",
          city: "Nugegoda",
          district: "Colombo",
          postalCode: "10250",
          proofChannel: "whatsapp",
          termsVersion: "2026-12-01",
          termsAcceptedAt: now(),
          termsText: "I agree to the Terms and the Privacy Policy.",
          cancelledReason: stage === "cancelled" ? "Customer request" : null,
          createdAt: now(),
          updatedAt: now(),
          ...overrides,
        })
        .returning(),
    );
    for (let i = 0; i < items; i++) {
      await db.insert(orderItems).values({
        id: random.uuid(),
        orderId: order.id,
        productId: product.id,
        productName: product.name,
        productSlug: product.slug,
        kind: product.kind,
        sizeLabel: size.label,
        sizeDims: "12 × 16 in",
        colourName: colour.name,
        colourHex: colour.hex,
        unitPriceCents,
        qty: 1,
        createdAt: now(),
      });
    }
    return order;
  }

  async function makePaymentAttempt(
    options: { readonly order?: Row<typeof orders> } & Insert<typeof paymentAttempts> = {},
  ): Promise<Row<typeof paymentAttempts>> {
    const { order: given, ...overrides } = options;
    const order = given ?? (await makeOrder({ stage: "awaiting_payment", paymentStatus: "pending" }));
    const attemptNo = overrides.attemptNo ?? 1;
    return first(
      await db
        .insert(paymentAttempts)
        .values({
          id: random.uuid(),
          orderId: order.id,
          attemptNo,
          payhereOrderId: `${order.number}-${attemptNo}`,
          amountCents: order.totalCents,
          amountStr: `${Math.trunc(order.totalCents / 100)}.${String(order.totalCents % 100).padStart(2, "0")}`,
          createdAt: now(),
          updatedAt: now(),
          ...overrides,
        })
        .returning(),
    );
  }

  async function makeProof(
    options: { readonly order?: Row<typeof orders> } & Insert<typeof proofs> = {},
  ): Promise<Row<typeof proofs>> {
    const { order: given, ...overrides } = options;
    const order = given ?? (await makeOrder({ stage: "proof_sent" }));
    const upload = await makeUpload({ purpose: "proof", ownerType: "order", ownerRef: order.id });
    return first(
      await db
        .insert(proofs)
        .values({
          id: random.uuid(),
          orderId: order.id,
          version: 1,
          uploadId: upload.id,
          tokenHash: hex64(),
          sentVia: "whatsapp",
          sentAt: now(),
          expiresAt: new Date(now().getTime() + 14 * 86_400_000),
          createdAt: now(),
          ...overrides,
        })
        .returning(),
    );
  }

  return {
    makeAdmin,
    makeCustomer,
    makeOtp,
    makeCategory,
    makeUpload,
    makeProduct,
    makeOrder,
    makePaymentAttempt,
    makeProof,
  };
}
