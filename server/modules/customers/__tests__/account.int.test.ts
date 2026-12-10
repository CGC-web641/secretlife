import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { consents, customerAddresses, customers, orderItems, orders } from "@/server/db/schema";
import { ConflictError, NotFoundError, ValidationError } from "@/server/lib/errors";
import { AddressInput, DELETE_BLOCKED_MESSAGE, emailChangedContext, MAX_ADDRESSES } from "@/server/modules/customers";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createCustomerHarness, type CustomerHarness, type TestCustomer } from "./customer-harness";

let testDb: TestDb;
let h: CustomerHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = createCustomerHarness(testDb.db);
});

const db = () => testDb.db;
const address = (overrides: Record<string, string> = {}) =>
  AddressInput.parse({ recipientName: "Nimali Perera", line1: "5, Lake Drive", city: "Kandy", district: "Kandy", ...overrides });

describe("profile", () => {
  it("shows the signed-in customer's profile and updates the name", async () => {
    const customer = await h.customer();
    await h.c.customers.account.updateName(h.customerRc(customer), "Nimali P.");
    expect(await h.c.customers.account.getProfile(h.customerRc(customer))).toMatchObject({ fullName: "Nimali P.", email: customer.email, verified: true });
    expect(await h.auditActions()).toEqual(["customer.profile.updated"]);
  });
});

describe("email change", () => {
  const NEW = "nimali.new@example.test";

  async function confirmChange(customer: TestCustomer): Promise<string> {
    await h.c.customers.account.requestEmailChange(h.customerRc(customer), { newEmail: NEW, password: customer.password });
    const { sessionToken } = await h.c.customers.account.confirmEmailChange(h.customerRc(customer), { newEmail: NEW, code: h.lastCode(NEW) });
    return sessionToken;
  }

  it("needs the current password", async () => {
    const customer = await h.customer();
    const error = await h.c.customers.account.requestEmailChange(h.customerRc(customer), { newEmail: NEW, password: "wrong-password" }).catch((e: unknown) => e);
    expect((error as ValidationError).fieldErrors?.password).toEqual(["That password isn't right."]);
    expect(h.c.ports.email.sent).toEqual([]);
  });

  it("sends the code to the new address, switches the email, rotates the session and notifies the old address", async () => {
    const customer = await h.customer();
    const oldSession = await h.signIn(customer);
    const sessionToken = await confirmChange(customer);

    const [row] = await db().select().from(customers).where(eq(customers.id, customer.id));
    expect(row?.email).toBe(NEW);
    expect((await h.c.customers.sessions.resolve(oldSession)).actor.type).toBe("anonymous");
    expect((await h.c.customers.sessions.resolve(sessionToken)).identity?.email).toBe(NEW);
    const [message] = await h.outboxMessages();
    expect(message?.type).toBe("customer.email_changed");
    const previous = await h.c.ports.secretBox.decrypt(String(message?.payload.previousEmailEnc), emailChangedContext(customer.id));
    expect(previous).toBe(customer.email);
  });

  it("won't use another customer's code, and sends nothing for an address that already has an account", async () => {
    const customer = await h.customer();
    const other = await h.customer({ email: NEW });
    await h.c.customers.account.requestEmailChange(h.customerRc(customer), { newEmail: NEW, password: customer.password });
    expect(h.subjectsTo(NEW)).toEqual([]);
    await expect(h.c.customers.account.confirmEmailChange(h.customerRc(other), { newEmail: NEW, code: "123456" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("refuses the switch when the address was taken in the meantime", async () => {
    const customer = await h.customer();
    await h.c.customers.account.requestEmailChange(h.customerRc(customer), { newEmail: NEW, password: customer.password });
    await h.customer({ email: NEW });
    await expect(h.c.customers.account.confirmEmailChange(h.customerRc(customer), { newEmail: NEW, code: h.lastCode(NEW) })).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("password change", () => {
  it("needs the current password and a strong new one, then signs out other devices", async () => {
    const customer = await h.customer();
    const other = await h.signIn(customer);
    const rc = h.customerRc(customer);
    await expect(h.c.customers.account.changePassword(rc, { currentPassword: "nope", newPassword: "Another-good-one-2027", confirmPassword: "Another-good-one-2027" })).rejects.toBeInstanceOf(ValidationError);
    await expect(h.c.customers.account.changePassword(rc, { currentPassword: customer.password, newPassword: "password1", confirmPassword: "password1" })).rejects.toBeInstanceOf(ValidationError);
    await h.c.customers.account.changePassword(rc, { currentPassword: customer.password, newPassword: "Another-good-one-2027", confirmPassword: "Another-good-one-2027" });
    expect((await h.c.customers.sessions.resolve(other)).actor.type).toBe("anonymous");
    expect((await h.outboxMessages()).map((m) => m.type)).toEqual(["customer.password_changed"]);
  });
});

describe("addresses", () => {
  it("adds, edits, sets the default and removes, keeping exactly one default", async () => {
    const customer = await h.customer({ addresses: 1 });
    const rc = h.customerRc(customer);
    const { id } = await h.c.customers.addresses.addAddress(rc, address({ label: "Work", makeDefault: "on" }));
    let list = await h.c.customers.addresses.listAddresses(rc);
    expect(list.filter((a) => a.isDefault).map((a) => a.id)).toEqual([id]);

    await h.c.customers.addresses.updateAddress(rc, { ...address({ city: "Peradeniya" }), addressId: id });
    expect((await h.c.customers.addresses.listAddresses(rc)).find((a) => a.id === id)?.city).toBe("Peradeniya");

    await h.c.customers.addresses.removeAddress(rc, id);
    list = await h.c.customers.addresses.listAddresses(rc);
    expect(list).toHaveLength(1);
    expect(list[0]?.isDefault).toBe(true);
  });

  it("allows at most 5 addresses", async () => {
    const customer = await h.customer({ addresses: MAX_ADDRESSES });
    await expect(h.c.customers.addresses.addAddress(h.customerRc(customer), address())).rejects.toThrow(/up to 5/);
  });

  it("enforces a single default in the database too", async () => {
    const customer = await h.customer({ addresses: 2 });
    await expect(db().update(customerAddresses).set({ isDefault: true }).where(eq(customerAddresses.customerId, customer.id))).rejects.toThrow();
  });

  it("can't touch another customer's address", async () => {
    const owner = await h.customer();
    const [theirs] = await h.c.customers.addresses.listAddresses(h.customerRc(owner));
    const intruder = h.customerRc(await h.customer());
    const id = theirs?.id ?? "";
    await expect(h.c.customers.addresses.updateAddress(intruder, { ...address(), addressId: id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(h.c.customers.addresses.removeAddress(intruder, id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(h.c.customers.addresses.setDefaultAddress(intruder, id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("privacy", () => {
  it("exports only this customer's data", async () => {
    const customer = await h.customer();
    const other = await h.customer();
    await h.f.makeOrder({ customer: await h.row(customer) });
    await h.f.makeOrder({ customer: await h.row(other) });
    const data = await h.c.customers.privacy.exportData(h.customerRc(customer));
    const json = JSON.stringify(data);
    expect(json).toContain(customer.email);
    expect(json).not.toContain(other.email);
    expect(json).not.toContain("passwordHash");
    expect(data.orders).toHaveLength(1);
  });

  it("records marketing consent changes as history", async () => {
    const customer = await h.customer();
    await h.c.customers.privacy.setMarketingConsent(h.customerRc(customer), true);
    await h.c.customers.privacy.setMarketingConsent(h.customerRc(customer), false);
    const rows = await db().select().from(consents).where(eq(consents.customerId, customer.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.withdrawnAt).not.toBeNull();
    expect((await h.c.customers.account.getProfile(h.customerRc(customer))).marketingConsent).toBe(false);
  });

  it("blocks deletion while an order is unfinished", async () => {
    const customer = await h.customer();
    await h.f.makeOrder({ customer: await h.row(customer), stage: "production" });
    await expect(h.c.customers.privacy.deleteAccount(h.customerRc(customer), { password: customer.password, confirmation: "DELETE" })).rejects.toThrow(DELETE_BLOCKED_MESSAGE);
  });

  it("deletes: anonymises the account and orders, keeps totals, revokes sessions and queues the photo clean-up", async () => {
    const customer = await h.customer();
    const order = await h.f.makeOrder({ customer: await h.row(customer), stage: "cancelled", cancelledReason: "Test" });
    const token = await h.signIn(customer);
    await expect(h.c.customers.privacy.deleteAccount(h.customerRc(customer), { password: "wrong", confirmation: "DELETE" })).rejects.toBeInstanceOf(ValidationError);
    await h.c.customers.privacy.deleteAccount(h.customerRc(customer), { password: customer.password, confirmation: "DELETE" });

    const [after] = await db().select().from(customers).where(eq(customers.id, customer.id));
    expect(after).toMatchObject({ status: "deleted", fullName: "Deleted customer", email: `deleted-${customer.id}@deleted.invalid` });
    const [anonOrder] = await db().select().from(orders).where(eq(orders.id, order.id));
    expect(anonOrder).toMatchObject({ contactName: "Deleted customer", address: "Removed", totalCents: order.totalCents });
    expect(JSON.stringify(anonOrder)).not.toContain(customer.email);
    expect((await db().select().from(orderItems).where(eq(orderItems.orderId, order.id)))[0]?.personalisation).toEqual({});
    expect(await db().select().from(customerAddresses).where(eq(customerAddresses.customerId, customer.id))).toEqual([]);
    expect((await h.c.customers.sessions.resolve(token)).actor.type).toBe("anonymous");
    expect((await h.outboxMessages()).map((m) => m.type)).toEqual(["customer.deleted"]);
    await expect(h.signIn(customer)).rejects.toBeDefined();
  });
});
