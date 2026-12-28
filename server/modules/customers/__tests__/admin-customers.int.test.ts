import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, customers } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { DELETE_BLOCKED_MESSAGE } from "@/server/modules/customers";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createCustomerHarness, type CustomerHarness } from "./customer-harness";

// Prompt 13 (customer accounts amendment): Admin → Customers. Owner only; every change and
// export audited; deletion is the same erasure as self-service.

let testDb: TestDb;
let h: CustomerHarness;
let owner: RequestContext;
let designer: RequestContext;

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
});

const admin = () => h.c.customers.admin;
const actionsAudited = async (action: string) => testDb.db.select().from(auditLog).where(eq(auditLog.action, action));

describe("search and view", () => {
  it("finds customers by part of the name or email, newest first", async () => {
    const nimali = await h.customer({ email: "nimali@example.test" });
    h.c.ports.clock.advance(60_000);
    await h.customer({ email: "kasun@example.test" });
    expect((await admin().search(owner, {})).items.map((c) => c.email)).toEqual(["kasun@example.test", "nimali@example.test"]);
    expect((await admin().search(owner, { q: "NIMALI" })).items.map((c) => c.id)).toEqual([nimali.id]);
    expect((await admin().search(owner, { q: "%" })).items).toEqual([]); // wildcards match literally
  });

  it("filters by status and pages with a cursor", async () => {
    for (let i = 0; i < 3; i++) {
      await h.customer();
      h.c.ports.clock.advance(1000);
    }
    await h.customer({ status: "disabled" });
    expect((await admin().search(owner, { status: "disabled" })).items).toHaveLength(1);
    const first = await admin().search(owner, { limit: 2 });
    expect(first.nextCursor).not.toBeNull();
    const second = await admin().search(owner, { limit: 2, cursor: first.nextCursor ?? "" });
    expect([...first.items, ...second.items].map((c) => c.id)).toHaveLength(4);
    expect(second.nextCursor).toBeNull();
  });

  it("shows one customer with orders, addresses (no street lines), consents and verified status", async () => {
    const customer = await h.customer({ addresses: 1 });
    const order = await h.f.makeOrder({ customer: await h.row(customer) });
    const view = await admin().get(owner, { customerId: customer.id });
    expect(view).toMatchObject({ id: customer.id, email: customer.email, status: "active", verified: true, marketingConsent: false });
    expect(view.orders).toEqual([expect.objectContaining({ number: order.number, totalCents: order.totalCents })]);
    expect(view.addresses).toHaveLength(1);
    expect(Object.keys(view.addresses[0] ?? {})).not.toContain("line1");
    await expect(admin().get(owner, { customerId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow(NotFoundError);
  });
});

describe("disable and enable", () => {
  it("disabling signs the customer out everywhere and blocks login; enabling restores it; both audited", async () => {
    const customer = await h.customer();
    const token = await h.signIn(customer);
    expect(await admin().setDisabled(owner, { customerId: customer.id, disabled: true, reason: "Abusive messages" })).toMatchObject({ status: "disabled" });
    expect((await h.c.customers.sessions.resolve(token)).actor.type).toBe("anonymous");
    await expect(h.signIn(customer)).rejects.toBeDefined();
    await admin().setDisabled(owner, { customerId: customer.id, disabled: false });
    await expect(h.signIn(customer)).resolves.toEqual(expect.any(String));
    expect((await actionsAudited("customer.disabled"))[0]).toMatchObject({ actorType: "admin", entityId: customer.id });
    expect(await actionsAudited("customer.enabled")).toHaveLength(1);
  });

  it("a ban needs the owner's reason, keeps it while banned and clears it when lifted", async () => {
    const customer = await h.customer();
    await expect(admin().setDisabled(owner, { customerId: customer.id, disabled: true })).rejects.toThrow(ValidationError);
    await expect(admin().setDisabled(owner, { customerId: customer.id, disabled: true, reason: "  " })).rejects.toThrow(ValidationError);
    expect((await h.row(customer)).status).toBe("active");
    expect(await admin().setDisabled(owner, { customerId: customer.id, disabled: true, reason: " Fake orders " })).toMatchObject({ status: "disabled", banReason: "Fake orders" });
    expect((await admin().get(owner, { customerId: customer.id })).banReason).toBe("Fake orders");
    expect(await admin().setDisabled(owner, { customerId: customer.id, disabled: false })).toMatchObject({ status: "active", banReason: null });
  });

  it("a banned customer's email can't be used to sign up again", async () => {
    const customer = await h.customer({ email: "banned@example.test" });
    await admin().setDisabled(owner, { customerId: customer.id, disabled: true, reason: "Abusive messages" });
    await h.c.customers.registration.register(h.rc(), h.registerInput({ email: "banned@example.test" }));
    expect(await testDb.db.select().from(customers).where(eq(customers.email, "banned@example.test"))).toEqual([expect.objectContaining({ id: customer.id, status: "disabled" })]);
  });

  it("can't change a deleted account", async () => {
    const customer = await h.customer();
    await testDb.db.update(customers).set({ status: "deleted", deletedAt: h.c.ports.clock.now() }).where(eq(customers.id, customer.id));
    await expect(admin().setDisabled(owner, { customerId: customer.id, disabled: false })).rejects.toThrow(NotFoundError);
  });
});

describe("data requests", () => {
  it("exports the customer's data as JSON, audited as a staff export", async () => {
    const customer = await h.customer();
    const data = await admin().exportData(owner, { customerId: customer.id });
    expect(data).toMatchObject({ account: { email: customer.email }, orders: [] });
    expect((await actionsAudited("customer.data_exported_by_staff"))[0]).toMatchObject({ actorType: "admin", entityId: customer.id });
  });

  it("erases an account on request after a typed confirmation, keeping order totals", async () => {
    const customer = await h.customer();
    const order = await h.f.makeOrder({ customer: await h.row(customer), stage: "cancelled", cancelledReason: "Test" });
    await expect(admin().deleteAccount(owner, { customerId: customer.id, confirm: "delete" })).rejects.toThrow(ValidationError);
    await admin().deleteAccount(owner, { customerId: customer.id, confirm: "DELETE" });
    expect(await h.row(customer)).toMatchObject({ status: "deleted", fullName: "Deleted customer" });
    expect((await h.outboxMessages()).map((m) => m.type)).toEqual(["customer.deleted"]);
    expect(await actionsAudited("customer.deleted_by_staff")).toHaveLength(1);
    expect((await admin().get(owner, { customerId: customer.id })).orders[0]?.totalCents).toBe(order.totalCents);
    await expect(admin().deleteAccount(owner, { customerId: customer.id, confirm: "DELETE" })).rejects.toThrow(NotFoundError);
  });

  it("refuses to erase while an order is unfinished", async () => {
    const customer = await h.customer();
    await h.f.makeOrder({ customer: await h.row(customer), stage: "designing" });
    await expect(admin().deleteAccount(owner, { customerId: customer.id, confirm: "DELETE" })).rejects.toThrow(ConflictError);
    await expect(admin().deleteAccount(owner, { customerId: customer.id, confirm: "DELETE" })).rejects.toThrow(DELETE_BLOCKED_MESSAGE);
  });
});

describe("access", () => {
  it.each([["designer", ForbiddenError], ["anonymous", UnauthorizedError]] as const)("is owner only: refuses the %s", async (who, error) => {
    const rc = who === "designer" ? designer : h.rc();
    const customer = await h.customer();
    await expect(admin().search(rc, {})).rejects.toThrow(error);
    await expect(admin().get(rc, { customerId: customer.id })).rejects.toThrow(error);
    await expect(admin().setDisabled(rc, { customerId: customer.id, disabled: true, reason: "Abusive messages" })).rejects.toThrow(error);
    await expect(admin().exportData(rc, { customerId: customer.id })).rejects.toThrow(error);
    await expect(admin().deleteAccount(rc, { customerId: customer.id, confirm: "DELETE" })).rejects.toThrow(error);
    expect((await h.row(customer)).status).toBe("active");
  });

  it("refuses a customer session even for their own account", async () => {
    const customer = await h.customer();
    await expect(admin().get(h.customerRc(customer), { customerId: customer.id })).rejects.toThrow();
  });
});
