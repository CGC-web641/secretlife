import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, orders, settings, uploads } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { createCheckoutHarness, type CheckoutHarness } from "@/server/modules/checkout/__tests__/checkout-harness";
import { SETTING_KEYS, SETTING_SCHEMAS, type SettingKey } from "@/shared/schemas/settings";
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

/** A library image the valid banner uses; each test starts with it. */
const BANNER_ID = "00000000-0000-4000-8000-000000000001";

/** One valid and one invalid value per key. */
const CASES: Record<SettingKey, readonly [valid: unknown, invalid: unknown]> = {
  shop_name: ["Secret Life Frames", ""],
  support_email: ["Orders@SecretLife.lk", "not-an-email"],
  whatsapp_number: ["077 123 4567", "12345"],
  google_review_url: ["https://g.page/r/secretlife/review", "http://g.page/insecure"],
  social_links: [{ instagram: "https://instagram.com/secretlife", facebook: "", tiktok: "", youtube: "" }, { instagram: "javascript:alert(1)", facebook: "", tiktok: "", youtube: "" }],
  hero_banners: [[{ imageUploadId: BANNER_ID, phoneImageUploadId: null, alt: "Desk calendars" }], [{ imageUploadId: BANNER_ID, phoneImageUploadId: null, alt: "" }]],
  promo_popup: [{ enabled: true, kind: "new_arrivals", imageUploadId: BANNER_ID, alt: "New frames", buttonLabel: "See them", note: "" }, { enabled: true, kind: "new_arrivals", imageUploadId: BANNER_ID, alt: "", buttonLabel: "See them", note: "" }],
  special_offer: [{ eyebrow: "", title: "Season sale", text: "", imageUploadId: null }, { eyebrow: "", title: "", text: "", imageUploadId: null }],
  customer_reviews: [[{ quote: "Beautiful frame", name: "Amanda P." }], [{ quote: "Beautiful frame", name: "" }]],
  bank_transfer_enabled: [false, "yes"],
  bank_transfer_details: [BANK, { ...BANK, accountNumber: "<script>" }],
  delivery_fee_cents: [50_000, -1],
  free_delivery_threshold_cents: [1_500_000, 1.5],
  unpaid_expiry_hours_card: [12, 0],
  unpaid_expiry_hours_bank: [48, 500],
  free_revisions: [3, 21],
  retention_days_photos: [10, 16],
  couriers: [["Koombiyo", "Domex"], []],
  courier_tracking_urls: [{ Koombiyo: "https://koombiyo.lk/track?no={tracking}" }, { Koombiyo: "https://koombiyo.lk/track" }],
  quiet_hours_enabled: [false, "off"],
  campaign_daily_limit: [400, 0],
  csp_enforce: [true, "on"],
};

describe("each key's schema", () => {
  beforeEach(() => h.f.makeUpload({ id: BANNER_ID, purpose: "category_image" }));

  it("covers every key", () => {
    expect(Object.keys(CASES).sort()).toEqual([...SETTING_KEYS].sort());
  });

  it.each(Object.entries(CASES))("%s accepts a valid value and refuses an invalid one", async (key, [valid, invalid]) => {
    await expect(update(key, invalid)).rejects.toThrow(ValidationError);
    expect(await testDb.db.select().from(settings).where(eq(settings.key, key))).toHaveLength(0);
    await expect(update(key, valid)).resolves.toEqual({ changed: [key] });
  });

  it.each(Object.entries(CASES))("%s reads back exactly as it was saved", async (key, [valid]) => {
    // Regression: saved social links read back as all empty, because the stored nulls failed the schema.
    await update(key, valid);
    const { values } = await service().editView(owner);
    expect(values[key as SettingKey]).toEqual(SETTING_SCHEMAS[key as SettingKey].parse(valid));
  });

  it("completes social links typed without https://, and still refuses other schemes", async () => {
    const links = { instagram: "www.instagram.com/secretlife", facebook: " facebook.com/secretlife ", tiktok: "", youtube: "" };
    await update("social_links", links);
    expect((await h.c.seo.data.shop()).socialLinks).toEqual([
      { network: "instagram", url: "https://www.instagram.com/secretlife" },
      { network: "facebook", url: "https://facebook.com/secretlife" },
    ]);
    for (const facebook of ["http://facebook.com/x", "javascript:alert(1)", "secretlife"]) {
      await expect(update("social_links", { ...links, facebook })).rejects.toThrow(ValidationError);
    }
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

describe("home page content", () => {
  const offer = { eyebrow: "This week", title: "Season sale", text: "Two for one", imageUploadId: null as string | null };
  const content = () => h.c.settings.home.content();

  it("has the standard offer and no customer comments until the owner adds them", async () => {
    expect(await content()).toEqual({ banners: [], popup: null, offer: { eyebrow: "Limited time", title: "Special offers", text: "", imageUrl: null }, reviews: [] });
  });

  it("gives visitors the owner's words, image and comments", async () => {
    const image = await h.f.makeUpload({ purpose: "category_image" });
    const reviews = [{ quote: "Beautiful frame", name: "Amanda P." }, { quote: "So quick", name: "Ravi" }];
    await service().updateSection(owner, { section: "home", values: { special_offer: { ...offer, imageUploadId: image.id }, customer_reviews: reviews } });
    const saved = await content();
    expect(saved).toMatchObject({ offer: { eyebrow: "This week", title: "Season sale", text: "Two for one" }, reviews });
    expect(saved.offer.imageUrl).toContain(image.key);
  });

  it("never publishes a customer's private file as the banner image", async () => {
    const photo = await h.f.makeUpload({ purpose: "photo" });
    await expect(update("special_offer", { ...offer, imageUploadId: photo.id })).rejects.toThrow(ValidationError);
    await testDb.db.insert(settings).values({ key: "special_offer", value: { ...offer, imageUploadId: photo.id }, updatedAt: h.c.ports.clock.now(), updatedBy: "test" });
    expect((await content()).offer.imageUrl).toBeNull();
  });

  it("keeps customers' names and words out of the append-only audit log", async () => {
    await update("customer_reviews", [{ quote: "Beautiful frame", name: "Amanda P." }]);
    const [row] = await testDb.db.select().from(auditLog).where(eq(auditLog.entityId, "customer_reviews"));
    expect(row?.details).toEqual({ before: { comments: 0 }, after: { comments: 1 } });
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

describe("the home page's top banners", () => {
  it("are public in the saved order, without those whose image is gone", async () => {
    const [a, b, phone, gone] = await Promise.all(Array.from({ length: 4 }, () => h.f.makeUpload({ purpose: "category_image" })));
    const row = (wide: typeof a, narrow: typeof a | null, alt: string) => ({ imageUploadId: wide?.id, phoneImageUploadId: narrow?.id ?? null, alt });
    await update("hero_banners", [row(b, phone, "Second upload"), row(gone, null, "Gone"), row(a, null, "First upload")]);
    await testDb.db.update(uploads).set({ status: "deleted" }).where(eq(uploads.id, gone?.id ?? ""));
    const url = (u: typeof a) => `https://images.secretlife.test/${u?.key}`;
    expect((await h.c.settings.home.content()).banners).toEqual([
      { url: url(b), phoneUrl: url(phone), alt: "Second upload" },
      { url: url(a), phoneUrl: null, alt: "First upload" },
    ]);
  });

  it("refuse a customer's photo", async () => {
    const photo = await h.f.makeUpload({ purpose: "photo" });
    await expect(update("hero_banners", [{ imageUploadId: photo.id, phoneImageUploadId: null, alt: "x" }])).rejects.toThrow(ValidationError);
  });
});

describe("the home page's pop-up", () => {
  const popup = { enabled: true, kind: "special_offers", alt: "Season sale", buttonLabel: "Shop the sale", note: "Ends Sunday" };
  const shown = async () => (await h.c.settings.home.content()).popup;

  it("is public only while it is on, with the owner's picture, or none to show the products", async () => {
    const image = await h.f.makeUpload({ purpose: "category_image" });
    const words = { kind: "special_offers", buttonLabel: "Shop the sale", note: "Ends Sunday" };
    await update("promo_popup", { ...popup, imageUploadId: image.id });
    expect(await shown()).toEqual({ ...words, picture: { id: image.id, url: `https://images.secretlife.test/${image.key}`, alt: "Season sale" } });
    await testDb.db.update(uploads).set({ status: "deleted" }).where(eq(uploads.id, image.id));
    expect(await shown()).toEqual({ ...words, picture: null });
    await update("promo_popup", { ...popup, alt: "", imageUploadId: null });
    expect(await shown()).toEqual({ ...words, picture: null });
    await update("promo_popup", { ...popup, enabled: false, imageUploadId: null });
    expect(await shown()).toBeNull();
  });

  it("needs a description for a picture, and refuses a customer's photo", async () => {
    const [image, photo] = await Promise.all([h.f.makeUpload({ purpose: "category_image" }), h.f.makeUpload({ purpose: "photo" })]);
    await expect(update("promo_popup", { ...popup, alt: " ", imageUploadId: image.id })).rejects.toThrow(ValidationError);
    await expect(update("promo_popup", { ...popup, imageUploadId: photo.id })).rejects.toThrow(ValidationError);
  });
});
