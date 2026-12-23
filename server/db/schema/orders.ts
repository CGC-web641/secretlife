import "server-only";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { addOns, productKindEnum, products } from "./catalog";
import { createdAt, id, isLowerCase, lengthBetween, timestamptz, updatedAt } from "./columns";
import { customers, districtEnum } from "./customers";
import { uploads } from "./media";
import { actorTypeEnum } from "./system";

export const paymentMethodEnum = pgEnum("payment_method", ["card", "bank"]);
export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "paid",
  "failed",
  "cancelled",
  "expired",
  "partially_refunded",
  "refunded",
  "charged_back",
]);
export const orderStageEnum = pgEnum("order_stage", [
  "awaiting_payment",
  "new",
  "designing",
  "proof_sent",
  "production",
  "ready_to_ship",
  "shipped",
  "cancelled",
]);
export const proofChannelEnum = pgEnum("proof_channel", ["whatsapp", "email"]);

/** Customer-facing order numbers SL2052, SL2053, ... Gaps after a rollback are acceptable. */
export const orderNumberSeq = pgSequence("order_number_seq", { startWith: 2052 });

export const orders = pgTable(
  "orders",
  {
    id: id(),
    number: text("number").notNull().default(sql`'SL' || nextval('order_number_seq')`),
    /** Every order belongs to a verified customer (no guest checkout). Accounts are anonymised, not deleted. */
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "restrict" }),
    idempotencyKey: uuid("idempotency_key").notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    paymentStatus: paymentStatusEnum("payment_status").notNull().default("pending"),
    stage: orderStageEnum("stage").notNull().default("awaiting_payment"),
    subtotalCents: integer("subtotal_cents").notNull(),
    addonsCents: integer("addons_cents").notNull(),
    shippingCents: integer("shipping_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    currency: text("currency").notNull().default("LKR"),
    // Contact snapshot copied at checkout, so later account edits never change a past order.
    contactName: text("contact_name").notNull(),
    contactEmail: text("contact_email").notNull(),
    phone: text("phone").notNull(),
    address: text("address").notNull(),
    apartment: text("apartment"),
    city: text("city").notNull(),
    district: districtEnum("district").notNull(),
    postalCode: text("postal_code"),
    occasion: text("occasion"),
    neededBy: date("needed_by", { mode: "string" }),
    giftMessage: text("gift_message"),
    proofChannel: proofChannelEnum("proof_channel").notNull(),
    // Electronic Transactions Act: what the customer agreed to for this purchase.
    termsVersion: text("terms_version").notNull(),
    termsAcceptedAt: timestamptz("terms_accepted_at").notNull(),
    termsText: text("terms_text").notNull(),
    expiresAt: timestamptz("expires_at"),
    cancelledReason: text("cancelled_reason"),
    needsReview: boolean("needs_review").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("orders_number_uq").on(t.number),
    uniqueIndex("orders_idempotency_key_uq").on(t.idempotencyKey),
    index("orders_customer_created_idx").on(t.customerId, t.createdAt.desc()),
    index("orders_stage_needed_by_idx").on(t.stage, t.neededBy),
    index("orders_payment_expiry_idx").on(t.paymentStatus, t.expiresAt),
    index("orders_phone_idx").on(t.phone),
    // The dashboard's period queries (revenue, sales by day, conversion; prompt 13).
    index("orders_created_at_idx").on(t.createdAt),
    check("orders_number_format", sql`${t.number} ~ '^SL[0-9]+$'`),
    check("orders_amounts_non_negative", sql`${t.subtotalCents} >= 0 and ${t.addonsCents} >= 0 and ${t.shippingCents} >= 0 and ${t.discountCents} >= 0`),
    check("orders_total_adds_up", sql`${t.totalCents} = ${t.subtotalCents} + ${t.addonsCents} + ${t.shippingCents} - ${t.discountCents}`),
    check("orders_total_positive", sql`${t.totalCents} > 0`),
    check("orders_currency_lkr", sql`${t.currency} = 'LKR'`),
    check("orders_contact_name_length", lengthBetween(t.contactName, 2, 80)),
    check("orders_contact_email_lower", isLowerCase(t.contactEmail)),
    check("orders_phone_e164", sql`${t.phone} ~ '^\\+947[0-9]{8}$'`),
    check("orders_postal_code", sql`${t.postalCode} ~ '^[0-9]{5}$'`),
    check("orders_gift_message_length", sql`${t.giftMessage} is null or char_length(${t.giftMessage}) <= 300`),
    check("orders_cancelled_has_reason", sql`${t.stage} <> 'cancelled' or ${t.cancelledReason} is not null`),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "restrict" }),
    // Snapshot of what was bought, so catalogue edits never rewrite history.
    productName: text("product_name").notNull(),
    productSlug: text("product_slug").notNull(),
    kind: productKindEnum("kind").notNull(),
    sizeLabel: text("size_label").notNull(),
    sizeDims: text("size_dims").notNull(),
    colourName: text("colour_name"),
    colourHex: text("colour_hex"),
    /** The frame type chosen; null when the product offered none (and on orders before frame types). */
    frameTypeName: text("frame_type_name"),
    unitPriceCents: integer("unit_price_cents").notNull(),
    qty: integer("qty").notNull(),
    /** Pieces taken from the product's stock: null = not counted, 0 = returned (ADR 0033). */
    stockTaken: integer("stock_taken"),
    personalisation: jsonb("personalisation").$type<Record<string, string>>().notNull().default({}),
    instructions: text("instructions"),
    createdAt: createdAt(),
  },
  (t) => [
    index("order_items_order_idx").on(t.orderId),
    index("order_items_product_idx").on(t.productId),
    check("order_items_unit_price_positive", sql`${t.unitPriceCents} > 0`),
    check("order_items_qty_range", sql`${t.qty} between 1 and 10`),
    check("order_items_stock_taken_range", sql`${t.stockTaken} is null or ${t.stockTaken} between 0 and ${t.qty}`),
    check("order_items_colour_hex_format", sql`${t.colourHex} is null or ${t.colourHex} ~ '^#[0-9a-fA-F]{6}$'`),
    check("order_items_frame_type_name_length", sql`${t.frameTypeName} is null or char_length(${t.frameTypeName}) between 2 and 40`),
    check("order_items_instructions_length", sql`${t.instructions} is null or char_length(${t.instructions}) <= 500`),
    check("order_items_personalisation_is_object", sql`jsonb_typeof(${t.personalisation}) = 'object'`),
  ],
);

export const orderItemPhotos = pgTable(
  "order_item_photos",
  {
    id: id(),
    orderItemId: uuid("order_item_id").notNull().references(() => orderItems.id, { onDelete: "cascade" }),
    slot: integer("slot").notNull(),
    uploadId: uuid("upload_id").notNull().references(() => uploads.id, { onDelete: "restrict" }),
  },
  (t) => [
    uniqueIndex("order_item_photos_slot_uq").on(t.orderItemId, t.slot),
    index("order_item_photos_upload_idx").on(t.uploadId),
    check("order_item_photos_slot_range", sql`${t.slot} between 1 and 12`),
  ],
);

export const orderAddOns = pgTable(
  "order_add_ons",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    addOnId: uuid("add_on_id").notNull().references(() => addOns.id, { onDelete: "restrict" }),
    nameSnapshot: text("name_snapshot").notNull(),
    priceCents: integer("price_cents").notNull(),
  },
  (t) => [
    uniqueIndex("order_add_ons_order_add_on_uq").on(t.orderId, t.addOnId),
    check("order_add_ons_price_non_negative", sql`${t.priceCents} >= 0`),
  ],
);

/** Customer-visible timeline. Append-only: a trigger (migration 0003) blocks UPDATE. */
export const orderEvents = pgTable(
  "order_events",
  {
    id: id(),
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    actorType: actorTypeEnum("actor_type").notNull(),
    actorId: text("actor_id"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    index("order_events_order_created_idx").on(t.orderId, t.createdAt),
    check("order_events_type_format", sql`${t.type} ~ '^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)*$'`),
  ],
);
