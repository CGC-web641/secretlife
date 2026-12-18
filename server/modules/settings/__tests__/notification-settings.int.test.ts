import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { outbox, settings } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, UnauthorizedError } from "@/server/lib/errors";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { FREE_REVISIONS_DEFAULT, NOTIFICATION_DEFAULTS } from "..";

// Prompt 11: the notification settings the outbox reads at send time. Since prompt 13 the owner
// edits them in the Settings area (StoreSettingsService; see settings.int.test.ts).

let testDb: TestDb;
let c: TestContainer;
let f: Factories;
let owner: RequestContext;
let designer: RequestContext;
const anonymous = testRequestContext({ type: "anonymous" });

const NIGHT = "2026-12-10T17:30:00.000Z"; // 23:00 in Colombo

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db, { now: NIGHT });
  f = createFactories({ db: testDb.db, random: c.ports.random, clock: c.ports.clock });
  const ownerRow = await f.makeAdmin({ role: "owner" });
  const designerRow = await f.makeAdmin({ role: "designer" });
  owner = testRequestContext({ type: "admin", id: ownerRow.id as AdminUserId, role: "owner" });
  designer = testRequestContext({ type: "admin", id: designerRow.id as AdminUserId, role: "designer" });
});

const reader = () => c.settings.forNotifications;

/** Saves what the old notification page saved, now through the Settings area (prompt 13). */
async function saveOwnerSettings(): Promise<void> {
  const store = c.settings.store;
  await store.updateSection(owner, { section: "store", values: { support_email: "  Studio@SecretLife.lk ", whatsapp_number: "077 123 4567", google_review_url: "https://g.page/r/secretlife/review" } });
  await store.updateSection(owner, { section: "notifications", values: { quiet_hours_enabled: false } });
  await store.updateSection(owner, { section: "studio", values: { free_revisions: 3 } });
}

describe("notification settings reader", () => {
  it("gives the defaults before the owner has saved anything", async () => {
    expect(await reader().settingsDto(testDb.db)).toEqual({ ...NOTIFICATION_DEFAULTS, freeRevisions: FREE_REVISIONS_DEFAULT });
    expect(await reader().reviewLinkConfigured(testDb.db)).toBe(false);
  });

  it("reads what the owner saved in the Settings area, normalised", async () => {
    await saveOwnerSettings();
    expect(await reader().settingsDto(testDb.db)).toEqual({ supportEmail: "studio@secretlife.lk", whatsappNumber: "+94771234567", googleReviewUrl: "https://g.page/r/secretlife/review", quietHoursEnabled: false, freeRevisions: 3 });
    expect(await reader().reviewLinkConfigured(testDb.db)).toBe(true);
  });

  it("turns review requests off when the link is cleared", async () => {
    await saveOwnerSettings();
    await c.settings.store.updateSection(owner, { section: "store", values: { google_review_url: "" } });
    expect((await reader().settingsDto(testDb.db)).googleReviewUrl).toBeNull();
  });

  it("falls back to the default when a stored value is malformed", async () => {
    await testDb.db.insert(settings).values({ key: "support_email", value: "not an email", updatedAt: c.ports.clock.now() });
    expect((await reader().settingsDto(testDb.db)).supportEmail).toBe(NOTIFICATION_DEFAULTS.supportEmail);
  });

  it("can't be changed by a designer or a signed-out visitor through the Settings area", async () => {
    await expect(c.settings.store.updateSection(anonymous, { section: "notifications", values: { quiet_hours_enabled: false } })).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(c.settings.store.updateSection(designer, { section: "notifications", values: { quiet_hours_enabled: false } })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await testDb.db.select().from(settings)).toHaveLength(0);
  });
});

describe("the outbox reads the settings at send time", () => {
  async function queueShipped() {
    const customer = await f.makeCustomer({ fullName: "Nethmi Perera" });
    const order = await f.makeOrder({ customer, stage: "shipped" });
    await c.ports.tx.run((tx) => c.ports.outbox.enqueue(tx, { type: "order.shipped", payload: { orderId: order.id, number: order.number, courier: "Koombiyo", tracking: "KB1" } }));
    return order;
  }

  it("holds customer email at night while quiet hours are on (the default)", async () => {
    await queueShipped();
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 0, postponed: 1 });
    expect(await testDb.db.select({ status: outbox.status }).from(outbox)).toEqual([{ status: "pending" }]);
  });

  it("sends at night once the owner turns quiet hours off, with replies going to the new support inbox", async () => {
    await saveOwnerSettings();
    const order = await queueShipped();
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 1 });
    expect(c.ports.email.sent[0]).toMatchObject({ to: order.contactEmail, replyTo: "studio@secretlife.lk" });
  });
});
