import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { customers, orderItems, productReviews } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { createCustomerHarness, type CustomerHarness, type TestCustomer } from "@/server/modules/customers/__tests__/customer-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// ADR 0036: star ratings on product pages. Any verified customer writes one per product (shown at
// once); the owner hides any; a ban hides the author's reviews; erasure deletes them.

let testDb: TestDb;
let h: CustomerHarness;
let owner: RequestContext;
let designer: RequestContext;
let productId: string;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = createCustomerHarness(testDb.db);
  owner = h.rc({ type: "admin", id: (await h.f.makeAdmin({ role: "owner" })).id as AdminUserId, role: "owner" });
  designer = h.rc({ type: "admin", id: (await h.f.makeAdmin({ role: "designer" })).id as AdminUserId, role: "designer" });
  productId = (await h.f.makeProduct()).product.id;
});

const reviews = () => h.c.reviews.product;
const admin = () => h.c.reviews.admin;
async function named(fullName: string): Promise<TestCustomer> {
  const c = await h.customer();
  await testDb.db.update(customers).set({ fullName }).where(eq(customers.id, c.id));
  return c;
}
const as = (c: TestCustomer) => h.customerRc(c);
const shown = (id = productId) => reviews().forProduct({ productId: id });

/** A paid order of this customer with this product: the factory's own product, retargeted. */
async function buys(c: TestCustomer, options: { stage?: "new" | "cancelled"; paymentStatus?: "paid" | "pending" } = {}): Promise<void> {
  const order = await h.f.makeOrder({ customer: await h.row(c), ...options, ...(options.stage === "cancelled" ? { cancelledReason: "Test" } : {}) });
  await testDb.db.update(orderItems).set({ productId }).where(eq(orderItems.orderId, order.id));
}

describe("writing a review", () => {
  it("shows it at once with the first name and last initial, audits it and emails the owner", async () => {
    const nimali = await named("Nimali Sanduni Perera");
    const saved = await reviews().save(as(nimali), { productId, rating: 5, comment: "  Beautiful frame, fast delivery.  " });
    expect(saved).toMatchObject({ rating: 5, comment: "Beautiful frame, fast delivery.", authorName: "Nimali P.", verifiedBuyer: false });
    expect(await shown()).toMatchObject({ count: 1, average: 5, distribution: [1, 0, 0, 0, 0], reviews: [{ id: saved.id }] });
    expect(await h.auditActions()).toContain("review.created");
    expect(await h.outboxMessages()).toEqual([{ type: "review.posted", payload: { reviewId: saved.id, rating: 5 } }]);
    expect(h.c.ports.cache.calls).toContainEqual({ tags: [`reviews:${productId}`], paths: [] });
  });

  it("takes stars alone, without words", async () => {
    const saved = await reviews().save(as(await h.customer()), { productId, rating: "3", comment: "" });
    expect(saved).toMatchObject({ rating: 3, comment: null });
  });

  it("keeps one review per customer: a second replaces the first and emails nobody", async () => {
    const c = await h.customer();
    const first = await reviews().save(as(c), { productId, rating: 2 });
    h.c.ports.clock.advance(60_000);
    const second = await reviews().save(as(c), { productId, rating: 4, comment: "Better than I thought." });
    expect(second.id).toBe(first.id);
    expect(await shown()).toMatchObject({ count: 1, average: 4 });
    expect((await h.outboxMessages()).map((m) => m.type)).toEqual(["review.posted"]);
    expect(await h.auditActions()).toEqual(expect.arrayContaining(["review.created", "review.updated"]));
  });

  it("marks a verified buyer only for a paid order with this product that isn't cancelled", async () => {
    const buyer = await h.customer();
    await buys(buyer);
    const unpaid = await h.customer();
    await buys(unpaid, { paymentStatus: "pending" });
    const cancelled = await h.customer();
    await buys(cancelled, { stage: "cancelled" });
    expect((await reviews().save(as(buyer), { productId, rating: 5 })).verifiedBuyer).toBe(true);
    expect((await reviews().save(as(unpaid), { productId, rating: 5 })).verifiedBuyer).toBe(false);
    expect((await reviews().save(as(cancelled), { productId, rating: 5 })).verifiedBuyer).toBe(false);
  });

  it.each([0, 6, 2.5, "x"])("refuses a rating of %s", async (rating) => {
    await expect(reviews().save(as(await h.customer()), { productId, rating })).rejects.toThrow(ValidationError);
  });

  it("refuses a comment over 1000 characters and unknown fields", async () => {
    const c = await h.customer();
    await expect(reviews().save(as(c), { productId, rating: 4, comment: "a".repeat(1001) })).rejects.toThrow(ValidationError);
    await expect(reviews().save(as(c), { productId, rating: 4, verifiedBuyer: true })).rejects.toThrow(ValidationError);
  });

  it("refuses a product that isn't on sale or doesn't exist", async () => {
    const draft = (await h.f.makeProduct({ status: "draft" })).product.id;
    const c = await h.customer();
    await expect(reviews().save(as(c), { productId: draft, rating: 4 })).rejects.toThrow(NotFoundError);
    await expect(reviews().save(as(c), { productId: "00000000-0000-4000-8000-000000000000", rating: 4 })).rejects.toThrow(NotFoundError);
  });

  it("needs a signed-in customer with a verified email; staff can't review", async () => {
    const c = await h.customer({ verified: false });
    await expect(reviews().save(h.rc(), { productId, rating: 4 })).rejects.toThrow(UnauthorizedError);
    await expect(reviews().save(h.rc({ type: "customer", id: c.id, verified: false }), { productId, rating: 4 })).rejects.toThrow(ForbiddenError);
    await expect(reviews().save(owner, { productId, rating: 4 })).rejects.toThrow(UnauthorizedError);
    expect(await testDb.db.select().from(productReviews)).toEqual([]);
  });
});

describe("reading reviews", () => {
  it("averages to one decimal and counts each star, newest first", async () => {
    for (const rating of [5, 4, 4]) {
      await reviews().save(as(await h.customer()), { productId, rating });
      h.c.ports.clock.advance(1000);
    }
    const page = await shown();
    expect(page).toMatchObject({ count: 3, average: 4.3, distribution: [1, 2, 0, 0, 0] });
    expect(page.reviews.map((r) => r.rating)).toEqual([4, 4, 5]);
    expect(Object.keys(page.reviews[0] ?? {})).not.toContain("customerId");
  });

  it("is empty for a product with no reviews, and each product has its own", async () => {
    const other = (await h.f.makeProduct()).product.id;
    await reviews().save(as(await h.customer()), { productId: other, rating: 1 });
    expect(await shown()).toEqual({ count: 0, average: null, distribution: [0, 0, 0, 0, 0], reviews: [] });
  });

  it("gives the form the customer's own review, and signedIn false to visitors", async () => {
    const c = await h.customer();
    expect(await reviews().mine(h.rc(), { productId })).toEqual({ signedIn: false });
    expect(await reviews().mine(as(c), { productId })).toEqual({ signedIn: true, verified: true, review: null });
    await reviews().save(as(c), { productId, rating: 3, comment: "Okay." });
    expect(await reviews().mine(as(c), { productId })).toEqual({ signedIn: true, verified: true, review: { rating: 3, comment: "Okay.", status: "visible" } });
    expect(await reviews().mine(as(await h.customer()), { productId })).toMatchObject({ review: null });
  });
});

describe("Admin → Reviews", () => {
  it("lists every review newest first with the product, filtered by status and stars", async () => {
    const a = await reviews().save(as(await h.customer()), { productId, rating: 5 });
    h.c.ports.clock.advance(1000);
    const b = await reviews().save(as(await h.customer()), { productId, rating: 1, comment: "Rubbish" });
    const page = await admin().search(owner, {});
    expect(page.items.map((r) => r.id)).toEqual([b.id, a.id]);
    expect(page.items[0]).toMatchObject({ status: "visible", authorBanned: false, product: { name: "Classic Photo Frame" } });
    expect((await admin().search(owner, { rating: "1" })).items.map((r) => r.id)).toEqual([b.id]);
    const first = await admin().search(owner, { limit: 1 });
    expect((await admin().search(owner, { limit: 1, cursor: first.nextCursor ?? "" })).items.map((r) => r.id)).toEqual([a.id]);
  });

  it("hides a review from the shop and shows it again, audited; an edit keeps it hidden", async () => {
    const c = await h.customer();
    const review = await reviews().save(as(c), { productId, rating: 1, comment: "Spam spam" });
    await admin().setHidden(owner, { reviewId: review.id, hidden: true });
    expect(await shown()).toMatchObject({ count: 0, reviews: [] });
    expect((await admin().search(owner, { status: "hidden" })).items.map((r) => r.id)).toEqual([review.id]);
    await reviews().save(as(c), { productId, rating: 2, comment: "Spam again" });
    expect(await reviews().mine(as(c), { productId })).toMatchObject({ review: { status: "hidden" } });
    expect((await shown()).count).toBe(0);
    await admin().setHidden(owner, { reviewId: review.id, hidden: false });
    expect((await shown()).count).toBe(1);
    expect(await h.auditActions()).toEqual(expect.arrayContaining(["review.hidden", "review.shown"]));
    await expect(admin().setHidden(owner, { reviewId: "00000000-0000-4000-8000-000000000000", hidden: true })).rejects.toThrow(NotFoundError);
  });

  it.each([["designer", ForbiddenError], ["anonymous", UnauthorizedError], ["customer", UnauthorizedError]] as const)("is owner only: refuses the %s", async (who, error) => {
    const c = await h.customer();
    const review = await reviews().save(as(c), { productId, rating: 4 });
    const rc = who === "designer" ? designer : who === "customer" ? as(c) : h.rc();
    await expect(admin().search(rc, {})).rejects.toThrow(error);
    await expect(admin().setHidden(rc, { reviewId: review.id, hidden: true })).rejects.toThrow(error);
    expect((await shown()).count).toBe(1);
  });
});

describe("banned and deleted customers", () => {
  it("a ban hides the customer's reviews and stops new ones; lifting it shows them again", async () => {
    const c = await h.customer();
    await reviews().save(as(c), { productId, rating: 1, comment: "Rude words" });
    await reviews().save(as(await h.customer()), { productId, rating: 5 });
    const token = await h.signIn(c);
    await h.c.customers.admin.setDisabled(owner, { customerId: c.id, disabled: true, reason: "Abusive reviews" });
    expect(await shown()).toMatchObject({ count: 1, average: 5 });
    expect((await admin().search(owner, {})).items.find((r) => r.customerId === c.id)).toMatchObject({ authorBanned: true });
    const { actor } = await h.c.customers.sessions.resolve(token);
    await expect(reviews().save(h.rc(actor), { productId, rating: 1 })).rejects.toThrow(UnauthorizedError);
    await h.c.customers.admin.setDisabled(owner, { customerId: c.id, disabled: false });
    expect(await shown()).toMatchObject({ count: 2, average: 3 });
  });

  it("deleting the account deletes the reviews; the export lists them", async () => {
    const c = await h.customer();
    await reviews().save(as(c), { productId, rating: 4, comment: "Lovely" });
    expect((await h.c.customers.admin.exportData(owner, { customerId: c.id }))["reviews"]).toEqual([expect.objectContaining({ productId, rating: 4, comment: "Lovely" })]);
    await h.c.customers.admin.deleteAccount(owner, { customerId: c.id, confirm: "DELETE" });
    expect(await testDb.db.select().from(productReviews)).toEqual([]);
    expect((await shown()).count).toBe(0);
  });
});
