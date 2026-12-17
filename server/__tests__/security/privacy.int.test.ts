import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, orders, paymentAttempts, uploads } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { createCustomerHarness, type CustomerHarness, type TestCustomer } from "@/server/modules/customers/__tests__/customer-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 15 task 11 (PDPA data-subject requests), end to end across modules: the owner's export
// holds everything about one customer and nothing about anyone else; erasure anonymises the
// account and its orders, keeps totals and payment ids for accounting, purges the customer's
// photos once the retention job drains the outbox, and is audited at every step.

let testDb: TestDb;
let h: CustomerHarness;
let owner: RequestContext;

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
});

const bytes = new Uint8Array([1, 2, 3]);

/** A customer with a finished, card-paid order, a payment attempt and a stored photo. */
async function customerWithHistory(email: string, phone: string) {
  const customer = await h.customer({ email });
  const order = await h.f.makeOrder({ customer: await h.row(customer), stage: "cancelled", cancelledReason: "Test", phone });
  const attempt = await h.f.makePaymentAttempt({ order, status: "success", payherePaymentId: `PH-${order.number}` });
  const photo = await h.f.makeUpload({ ownerType: "customer", ownerRef: customer.id, deleteAfter: null });
  await h.c.ports.storage.put({ bucket: "private", key: photo.key }, bytes, { contentType: "image/jpeg" });
  return { customer, order, attempt, photo };
}

const auditedActions = async (entityId: string): Promise<string[]> =>
  (await testDb.db.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, entityId))).map((row) => row.action);

describe("customer data export (owner)", () => {
  it("includes the customer's account, addresses and orders, and nothing about other customers", async () => {
    const nimali = await customerWithHistory("nimali@example.test", "+94771234567");
    const kasun = await customerWithHistory("kasun@example.test", "+94719876543");

    const data = await h.c.customers.admin.exportData(owner, { customerId: nimali.customer.id });
    const json = JSON.stringify(data);

    expect(data).toMatchObject({ account: { email: "nimali@example.test" } });
    expect(data.orders).toEqual([expect.objectContaining({ number: nimali.order.number, totalCents: nimali.order.totalCents })]);
    expect(json).toContain("+94771234567");
    for (const foreign of ["kasun@example.test", "+94719876543", kasun.order.number, kasun.customer.id]) expect(json).not.toContain(foreign);
  });

  it("never includes password hashes, session data or photo keys", async () => {
    const { customer, photo } = await customerWithHistory("nimali@example.test", "+94771234567");
    const json = JSON.stringify(await h.c.customers.admin.exportData(owner, { customerId: customer.id }));
    for (const secret of ["passwordHash", "$argon2", "sessionToken", photo.key]) expect(json).not.toContain(secret);
  });

  it("is audited as a staff export", async () => {
    const { customer } = await customerWithHistory("nimali@example.test", "+94771234567");
    await h.c.customers.admin.exportData(owner, { customerId: customer.id });
    expect(await auditedActions(customer.id)).toContain("customer.data_exported_by_staff");
  });
});

describe("deletion request (owner)", () => {
  async function eraseAndPurge(customer: TestCustomer): Promise<void> {
    await h.c.customers.admin.deleteAccount(owner, { customerId: customer.id, confirm: "DELETE" });
    expect(await h.c.jobs.runner.runJob("retention")).toMatchObject({ status: "succeeded", stats: { customersForgotten: 1, filesPurged: 1 } });
  }

  it("anonymises the customer's personal data on the account and their orders", async () => {
    const { customer, order } = await customerWithHistory("nimali@example.test", "+94771234567");
    await eraseAndPurge(customer);

    expect(await h.row(customer)).toMatchObject({ status: "deleted", fullName: "Deleted customer" });
    const [anon] = await testDb.db.select().from(orders).where(eq(orders.id, order.id));
    const json = JSON.stringify(anon);
    for (const pii of ["nimali@example.test", "+94771234567", order.contactName, order.contactEmail, order.phone, order.address]) expect(json).not.toContain(pii);
  });

  it("keeps order totals and payment ids for accounting", async () => {
    const { customer, order, attempt } = await customerWithHistory("nimali@example.test", "+94771234567");
    await eraseAndPurge(customer);

    const [kept] = await testDb.db.select().from(orders).where(eq(orders.id, order.id));
    expect(kept).toMatchObject({ number: order.number, totalCents: order.totalCents, paymentStatus: order.paymentStatus });
    const [payment] = await testDb.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, attempt.id));
    expect(payment).toMatchObject({ payhereOrderId: attempt.payhereOrderId, payherePaymentId: attempt.payherePaymentId, amountCents: attempt.amountCents, status: "success" });
  });

  it("purges the customer's photos from storage once the retention job runs", async () => {
    const { customer, photo } = await customerWithHistory("nimali@example.test", "+94771234567");
    await eraseAndPurge(customer);

    expect(await h.c.ports.storage.head({ bucket: "private", key: photo.key })).toBeNull();
    expect((await testDb.db.select().from(uploads).where(eq(uploads.id, photo.id)))[0]?.status).toBe("deleted");
  });

  it("leaves every other customer untouched", async () => {
    const nimali = await customerWithHistory("nimali@example.test", "+94771234567");
    const kasun = await customerWithHistory("kasun@example.test", "+94719876543");
    await eraseAndPurge(nimali.customer);

    expect(await h.row(kasun.customer)).toMatchObject({ status: "active", email: "kasun@example.test" });
    expect((await testDb.db.select().from(orders).where(eq(orders.id, kasun.order.id)))[0]).toMatchObject({ phone: "+94719876543" });
    expect(await h.c.ports.storage.head({ bucket: "private", key: kasun.photo.key })).not.toBeNull();
  });

  it("is audited: the erasure, the photo clean-up schedule and each purge", async () => {
    const { customer, photo } = await customerWithHistory("nimali@example.test", "+94771234567");
    await eraseAndPurge(customer);

    expect(await auditedActions(customer.id)).toEqual(expect.arrayContaining(["customer.deleted_by_staff", "media.deletion_scheduled"]));
    expect(await auditedActions(photo.id)).toEqual(["media.purged"]);
  });
});
