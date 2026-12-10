import "server-only";
import { eq } from "drizzle-orm";
import { orderAddOns, orderEvents, orderItems, orders, shipments } from "@/server/db/schema";
import { CURRENT_TERMS } from "@/shared/legal/terms-versions";
import * as mock from "@/shared/mock-data/orders";
import { required } from "./catalog";
import type { DemoCustomer } from "./people";
import { asDistrict, rupeesToCents, toE164, type CatalogRefs, type SeedContext } from "./types";

type MockOrder = mock.Order;
type PaymentMethod = "card" | "cod" | "bank";
type PaymentStatus = "pending" | "paid";

const METHODS: Record<MockOrder["payment"], PaymentMethod> = {
  Card: "card",
  "Cash on Delivery": "cod",
  "Bank Transfer": "bank",
};

/** Mock times have no zone: they are Colombo wall-clock times. */
const colombo = (localDateTime: string): Date => new Date(`${localDateTime}+05:30`);

/** Card and bank orders past awaiting_payment are paid; COD is paid on delivery, so still pending. */
function paymentStatusFor(method: PaymentMethod): PaymentStatus {
  return method === "cod" ? "pending" : "paid";
}

function totalsFor(o: MockOrder, refs: CatalogRefs): { subtotalCents: number; addonsCents: number; shippingCents: number; totalCents: number } {
  const subtotalCents = o.items.reduce((sum, i) => sum + rupeesToCents(i.price) * i.qty, 0);
  const addonsCents = o.addOns.reduce((sum, name) => sum + required(refs.addOns.get(name), `add-on ${name}`).priceCents, 0);
  const shippingCents = rupeesToCents(o.shippingFee);
  return { subtotalCents, addonsCents, shippingCents, totalCents: subtotalCents + addonsCents + shippingCents };
}

async function insertOrder(ctx: SeedContext, o: MockOrder, owner: DemoCustomer, refs: CatalogRefs): Promise<string> {
  const method = METHODS[o.payment];
  const placedAt = colombo(o.createdAt);
  const [row] = await ctx.tx
    .insert(orders)
    .values({
      id: ctx.random.uuid(), number: o.number, customerId: owner.id, idempotencyKey: ctx.random.uuid(),
      paymentMethod: method, paymentStatus: paymentStatusFor(method), stage: o.stage, ...totalsFor(o, refs),
      contactName: owner.fullName, contactEmail: owner.email, phone: toE164(o.customer.phone),
      address: o.shipping.address, apartment: o.shipping.apartment ?? null, city: o.shipping.city,
      district: asDistrict(o.shipping.district), postalCode: o.shipping.postalCode ?? null,
      occasion: o.occasion ?? null, neededBy: o.neededBy ?? null, giftMessage: o.giftMessage ?? null,
      proofChannel: o.customer.whatsapp ? "whatsapp" : "email",
      termsVersion: CURRENT_TERMS.version, termsAcceptedAt: placedAt, termsText: CURRENT_TERMS.text,
      createdAt: placedAt, updatedAt: ctx.clock.now(),
    })
    .returning({ id: orders.id });
  return required(row, `order ${o.number}`).id;
}

async function insertItems(ctx: SeedContext, orderId: string, o: MockOrder, refs: CatalogRefs): Promise<void> {
  for (const item of o.items) {
    const product = required(refs.products.get(item.productId), `product ${item.productId}`);
    const [sizeLabel = item.sizeLabel, sizeDims = ""] = item.sizeLabel.split(" · ");
    const personalisation = Object.fromEntries(Object.entries(item.personalisation).filter((e): e is [string, string] => typeof e[1] === "string"));
    await ctx.tx.insert(orderItems).values({
      id: ctx.random.uuid(), orderId, productId: product.id, productName: item.name, productSlug: product.slug, kind: product.kind,
      sizeLabel, sizeDims, colourName: item.colour, colourHex: refs.colourHex.get(item.colour) ?? null,
      unitPriceCents: rupeesToCents(item.price), qty: item.qty, personalisation, instructions: item.instructions ?? null,
      createdAt: colombo(o.createdAt),
    });
  }
}

async function insertExtras(ctx: SeedContext, orderId: string, o: MockOrder, context: { refs: CatalogRefs; owner: DemoCustomer; ownerStaffId: string }): Promise<void> {
  for (const name of o.addOns) {
    const addOn = required(context.refs.addOns.get(name), `add-on ${name}`);
    await ctx.tx.insert(orderAddOns).values({ id: ctx.random.uuid(), orderId, addOnId: addOn.id, nameSnapshot: name, priceCents: addOn.priceCents });
  }
  await ctx.tx.insert(orderEvents).values({
    id: ctx.random.uuid(), orderId, type: "order.placed", actorType: "customer", actorId: context.owner.id, createdAt: colombo(o.createdAt),
  });
  if (o.shipment) {
    await ctx.tx.insert(shipments).values({
      id: ctx.random.uuid(), orderId, courier: o.shipment.courier, tracking: o.shipment.tracking,
      shippedAt: colombo(o.shipment.shippedAt), shippedBy: context.ownerStaffId,
    });
  }
}

/**
 * The six admin-mockup orders, split between the two demo customers. Skipped when an order with
 * that number already exists, so re-running never duplicates them. Customer photos and proofs
 * aren't seeded: they belong to the private-upload flow (prompts 05 and 09).
 */
export async function seedSampleOrders(
  ctx: SeedContext,
  context: { readonly refs: CatalogRefs; readonly customers: readonly DemoCustomer[]; readonly ownerStaffId: string },
): Promise<number> {
  for (const [index, o] of mock.orders.entries()) {
    const existing = await ctx.tx.select({ id: orders.id }).from(orders).where(eq(orders.number, o.number));
    if (existing.length > 0) continue;
    const owner = required(context.customers[index % context.customers.length], "demo customer");
    const orderId = await insertOrder(ctx, o, owner, context.refs);
    await insertItems(ctx, orderId, o, context.refs);
    await insertExtras(ctx, orderId, o, { refs: context.refs, owner, ownerStaffId: context.ownerStaffId });
  }
  return mock.orders.length;
}
