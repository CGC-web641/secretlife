import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CustomerId } from "@/server/domain/ids";
import type { Actor } from "@/server/domain/request-context";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/lib/errors";
import { CUSTOMER_SESSION_ABSOLUTE_MS, CUSTOMER_SESSION_IDLE_MS } from "@/server/modules/customers";
import { createAuthHarness } from "@/server/modules/auth/__tests__/auth-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createCustomerHarness, type CustomerHarness } from "./customer-harness";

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

const DAY = 24 * 60 * 60_000;
const actorOf = async (token: string) => (await h.c.customers.sessions.resolve(token)).actor;

describe("customer sessions", () => {
  it("expire after 14 days idle", async () => {
    const token = await h.signIn(await h.customer());
    h.c.ports.clock.advance(CUSTOMER_SESSION_IDLE_MS - 60_000);
    expect((await actorOf(token)).type).toBe("customer");
    h.c.ports.clock.advance(CUSTOMER_SESSION_IDLE_MS - 60_000);
    expect((await actorOf(token)).type).toBe("customer"); // used yesterday, so still alive
    h.c.ports.clock.advance(CUSTOMER_SESSION_IDLE_MS);
    expect((await actorOf(token)).type).toBe("anonymous");
  });

  it("expire 30 days after login however active the customer is", async () => {
    const token = await h.signIn(await h.customer());
    for (let day = 0; day < 29; day++) {
      h.c.ports.clock.advance(DAY);
      expect((await actorOf(token)).type).toBe("customer");
    }
    h.c.ports.clock.advance(CUSTOMER_SESSION_ABSOLUTE_MS - 29 * DAY);
    expect((await actorOf(token)).type).toBe("anonymous");
  });

  it("issue a new id on every login (no fixation)", async () => {
    const customer = await h.customer();
    expect(await h.signIn(customer)).not.toBe(await h.signIn(customer));
  });

  it("can be listed and revoked one at a time, only by their owner", async () => {
    const customer = await h.customer();
    const phone = await h.signIn(customer, h.rc(undefined, { userAgent: "Phone" }));
    const laptop = await h.signIn(customer, h.rc(undefined, { userAgent: "Laptop" }));
    const list = await h.c.customers.sessions.listSessions(h.customerRc(customer), laptop);
    expect(list.map((s) => [s.userAgent, s.current]).sort()).toEqual([["Laptop", true], ["Phone", false]]);

    const other = await h.customer();
    const phoneId = list.find((s) => s.userAgent === "Phone")?.id ?? "";
    await expect(h.c.customers.sessions.revokeSession(h.customerRc(other), phoneId)).rejects.toBeInstanceOf(NotFoundError);
    await h.c.customers.sessions.revokeSession(h.customerRc(customer), phoneId);
    expect((await actorOf(phone)).type).toBe("anonymous");
    expect((await actorOf(laptop)).type).toBe("customer");
  });

  it("can all be ended with sign out of all devices", async () => {
    const customer = await h.customer();
    const a = await h.signIn(customer);
    const b = await h.signIn(customer);
    await h.c.customers.sessions.logoutAll(h.customerRc(customer));
    expect((await actorOf(a)).type).toBe("anonymous");
    expect((await actorOf(b)).type).toBe("anonymous");
  });

  it("end on logout, and a malformed or unknown cookie is simply anonymous", async () => {
    const token = await h.signIn(await h.customer());
    await h.c.customers.auth.logout(h.rc(), token);
    expect((await actorOf(token)).type).toBe("anonymous");
    expect((await actorOf("not-a-token")).type).toBe("anonymous");
    expect((await actorOf("A".repeat(43))).type).toBe("anonymous");
  });
});

describe("customer and staff identities never mix", () => {
  it("a staff session cookie isn't a customer session, and a customer cookie isn't a staff session", async () => {
    const staffHarness = createAuthHarness(testDb.db, 88);
    const staffToken = await staffHarness.signIn(await staffHarness.staff({ role: "owner" }));
    const customerToken = await h.signIn(await h.customer());
    expect((await h.c.customers.sessions.resolve(staffToken)).actor.type).toBe("anonymous");
    expect((await staffHarness.c.auth.sessions.resolve(customerToken)).actor.type).toBe("anonymous");
  });

  it("a customer can't reach any staff service (authz matrix: customer role)", async () => {
    const customer = await h.customer();
    const rc = h.customerRc(customer);
    const staff = h.c.auth;
    const calls: Array<[string, () => Promise<unknown>]> = [
      ["guard.requireRole", () => staff.guard.requireRole(rc, "owner", "designer")],
      ["sessions.logoutAll", () => staff.sessions.logoutAll(rc)],
      ["sessions.listSessions", () => staff.sessions.listSessions(rc, undefined)],
      ["directory.listUsers", () => staff.directory.listUsers(rc)],
      ["onboarding.inviteUser", () => staff.onboarding.inviteUser(rc, { email: "x@example.test", name: "Xavier", role: "owner" })],
    ];
    for (const [name, call] of calls) {
      const error = await call().catch((e: unknown) => e);
      expect([name, error instanceof UnauthorizedError || error instanceof ForbiddenError]).toEqual([name, true]);
    }
    expect(() => staff.guard.requireAdmin(rc)).toThrow(UnauthorizedError);
  });

  it("staff, system jobs and anonymous visitors can't use customer services", async () => {
    const actors: Actor[] = [
      { type: "anonymous" },
      { type: "admin", id: "7c9e6679-7425-40de-944b-e07fc1f90ae7" as never, role: "owner" },
      { type: "system", job: "x" },
    ];
    for (const actor of actors) {
      await expect(h.c.customers.account.getProfile(h.rc(actor))).rejects.toBeInstanceOf(UnauthorizedError);
      await expect(h.c.customers.addresses.listAddresses(h.rc(actor))).rejects.toBeInstanceOf(UnauthorizedError);
      await expect(h.c.orders.customerOrders.listMyOrders(h.rc(actor), { limit: 10 })).rejects.toBeInstanceOf(UnauthorizedError);
    }
    expect(() => h.c.customers.guard.requireVerifiedCustomer(h.rc({ type: "customer", id: "c" as CustomerId, verified: false }))).toThrow(ForbiddenError);
  });
});
