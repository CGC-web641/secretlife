import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, orders, settings } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { createCheckoutHarness, type CheckoutHarness } from "@/server/modules/checkout/__tests__/checkout-harness";
import { SETTING_KEYS, type SettingKey } from "@/shared/schemas/settings";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { testRequestContext } from "@/tests/setup/test-container";

// Prompt 13: the owner's Settings area. Every key has its own schema; a saved value changes what
// the consuming service does; owner only; every change audited with before and after.

let testDb: TestDb;
let h: CheckoutHarness;
let owner: RequestContext;
let designer: RequestContext;
const HOUR = 3_600_000;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCheckoutHarness(testDb.db);
  owner = testRequestContext({ type: "admin", id: (await h.f.makeAdmin({ role: "owner" })).id as AdminUserId, role: "owner" });
  designer = testRequestContext({ type: "admin", id: (await h.f.makeAdmin({ role: "designer" })).id as AdminUserId, role: "designer" });
});

const service = () => h.c.settings.store;
const update = (key: string, value: unknown) => service().update(owner, { key, value });

const BANK = { bank: "Commercial Bank", branch: "Nugegoda", accountName: "Secret Life (Pvt) Ltd", accountNumber: "8001 2345 6789" };

/** One valid and one invalid value per key. */
const CASES: Record<SettingKey, readonly [valid: unknown, invalid: unknown]> = {
  shop_name: ["Secret Life Frames", ""],
  support_email: ["Orders@SecretLife.lk", "not-an-email"],
  whatsapp_number: ["077 123 4567", "12345"],
  google_review_url: ["https://g.page/r/secretlife/review", "http://g.page/insecure"],
  social_links: [{ instagram: "https://instagram.com/secretlife", facebook: "", tiktok: "", youtube: "" }, { instagram: "javascript:alert(1)", facebook: "", tiktok: "", youtube: "" }],
  bank_transfer_enabled: [false, "yes"],
  bank_transfer_details: [BANK, { ...BANK, accountNumber: "<script>" }],
  delivery_fee_cents: [50_000, -1],
  free_delivery_threshold_cents: [1_500_000, 1.5],
  unpaid_expiry_hours_card: [12, 0],
  unpaid_expiry_hours_bank: [48, 500],
  turnstile_enabled: [true, 1],
  free_revisions: [3, 21],
  retention_days_photos: [60, 120],
  couriers: [["Koombiyo", "Domex"], []],
  courier_tracking_urls: [{ Koombiyo: "https://koombiyo.lk/track?no={tracking}" }, { Koombiyo: "https://koombiyo.lk/track" }],
  quiet_hours_enabled: [false, "off"],
  csp_enforce: [true, "on"],
};

describe("each key's schema", () => {
  it("covers every key", () => {
    expect(Object.keys(CASES).sort()).toEqual([...SETTING_KEYS].sort());
  });

  it.each(Object.entries(CASES))("%s accepts a valid value and refuses an invalid one", async (key, [valid, invalid]) => {
    await expect(update(key, invalid)).rejects.toThrow(ValidationError);
    expect(await testDb.db.select().from(settings).where(eq(settings.key, key))).toHaveLength(0);
    await expect(update(key, valid)).resolves.toEqual({ changed: [key] });
  });

  it("refuses an unknown key, and a key from another section", async () => {
    await expect(update("database_url", "x")).rejects.toThrow(ValidationError);
    await expect(service().updateSection(owner, { section: "store", values: { delivery_fee_cents: 1 } })).rejects.toThrow(ValidationError);
  });

  it("stores normalised values (lower-case email, E.164 phone, null link)", async () => {
    await service().updateSection(owner, { section: "store", values: { support_email: " Hello@SecretLife.LK ", whatsapp_number: "0771234567", google_review_url: "" } });
    const view = await service().view(owner);
    expect(view.values).toMatchObject({ support_email: "hello@secretlife.lk", whatsapp_number: "+94771234567", google_review_url: null });
  });
});

describe("a saved value changes behaviour", () => {
  it("the delivery fee and free-delivery threshold change the quote", async () => {
    const line = await h.line({ qty: 1, priceCents: 549_000 });
    const quote = () => h.c.pricing.quotes.quote({ items: [{ productId: line.productId, sizeId: line.sizeId, colourId: line.colourId, qty: 1 }], addOnCodes: [] });
    expect((await quote()).shippingCents).toBe(40_000);
    await update("delivery_fee_cents", 55_000);
    expect((await quote()).shippingCents).toBe(55_000);
    await update("free_delivery_threshold_cents", 500_000);
    expect((await quote()).shippingCents).toBe(0);
  });

  it("switching bank transfer off blocks bank orders in createOrder", async () => {
    await update("bank_transfer_enabled", false);
    const line = await h.line();
    await expect(h.c.checkout.orders.createOrder(h.rc, h.input([line], { paymentMethod: "bank" }), h.cart)).rejects.toThrow(ValidationError);
    expect(await testDb.db.select().from(orders)).toHaveLength(0);
  });

  it("the unpaid expiry hours set when a new order lapses", async () => {
    await update("unpaid_expiry_hours_bank", 48);
    await h.c.checkout.orders.createOrder(h.rc, h.input([await h.line()], { paymentMethod: "bank" }), h.cart);
    const [order] = await testDb.db.select().from(orders);
    expect(order?.expiresAt?.getTime()).toBe(h.c.ports.clock.now().getTime() + 48 * HOUR);
  });

  it("the free revisions reach the proofs module, and the couriers the orders module", async () => {
    await update("free_revisions", 4);
    await update("couriers", ["Pronto"]);
    expect(await h.c.settings.forProofs.freeRevisions(testDb.db)).toBe(4);
    expect(await h.c.settings.forOrders.couriers(testDb.db)).toEqual(["Pronto"]);
  });

  it("purges the public caches after a change, not after a no-op", async () => {
    await update("shop_name", "Secret Life");
    expect(h.c.ports.cache.calls).toHaveLength(0); // same as the default: nothing changed
    await update("shop_name", "Secret Life Frames");
    expect(h.c.ports.cache.all().tags).toEqual(expect.arrayContaining(["catalog", "settings"]));
  });
});

describe("access", () => {
  it.each([["designer", ForbiddenError], ["anonymous", UnauthorizedError]] as const)("refuses the %s every write and the edit view", async (who, error) => {
    const rc = who === "designer" ? designer : testRequestContext();
    await expect(service().update(rc, { key: "shop_name", value: "Hacked" })).rejects.toThrow(error);
    await expect(service().updateSection(rc, { section: "store", values: { shop_name: "Hacked" } })).rejects.toThrow(error);
    await expect(service().editView(rc)).rejects.toThrow(error);
    expect(await testDb.db.select().from(settings)).toHaveLength(0);
  });

  it("lets a designer read the studio section only", async () => {
    const view = await service().view(designer);
    expect(view.sections).toEqual(["studio"]);
    expect(Object.keys(view.values).sort()).toEqual(["courier_tracking_urls", "couriers", "free_revisions", "retention_days_photos"]);
    await expect(service().view(testRequestContext())).rejects.toThrow(UnauthorizedError);
  });
});

describe("audit and masking", () => {
  it("audits each changed key with before and after", async () => {
    await update("delivery_fee_cents", 45_000);
    const [row] = await testDb.db.select().from(auditLog).where(eq(auditLog.action, "settings.updated"));
    expect(row).toMatchObject({ actorType: "admin", entityType: "settings", entityId: "delivery_fee_cents", details: { before: 40_000, after: 45_000 } });
  });

  it("never returns or audits the bank account number unmasked, except in the owner's edit view", async () => {
    await update("bank_transfer_details", BANK);
    const [row] = await testDb.db.select().from(auditLog).where(eq(auditLog.entityId, "bank_transfer_details"));
    expect(JSON.stringify(row?.details)).not.toContain("8001 2345 6789");
    expect(row?.details).toMatchObject({ after: { accountNumber: "•••• 6789" } });
    expect((await service().view(owner)).values.bank_transfer_details?.accountNumber).toBe("•••• 6789");
    const edit = await service().editView(owner);
    expect(edit).toMatchObject({ unmasked: true, values: { bank_transfer_details: { accountNumber: "8001 2345 6789" } } });
    // Checkout still gets the real number for the customer's payment instructions.
    expect((await h.c.settings.forCheckout.checkoutSettings(testDb.db)).bankDetails.accountNumber).toBe("8001 2345 6789");
  });
});
