import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, outbox, settings } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { FREE_REVISIONS_DEFAULT, NOTIFICATION_DEFAULTS } from "..";

// Prompt 11: the owner's notification settings, and that the outbox uses them at send time.

let testDb: TestDb;
let c: TestContainer;
let f: Factories;
let owner: RequestContext;
let designer: RequestContext;
const anonymous = testRequestContext({ type: "anonymous" });

const NIGHT = "2026-12-10T17:30:00.000Z"; // 23:00 in Colombo

const VALID = {
  supportEmail: "  Studio@SecretLife.lk ", whatsappNumber: "077 123 4567", googleReviewUrl: "https://g.page/r/secretlife/review",
  quietHoursEnabled: false, freeRevisions: "3",
};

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

const service = () => c.settings.notifications;

async function fieldErrorsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(ValidationError);
  return Object.keys((error as ValidationError).fieldErrors ?? {}).sort();
}

describe("notification settings", () => {
  it("shows the defaults before the owner has saved anything", async () => {
    expect(await service().get(owner)).toEqual({ ...NOTIFICATION_DEFAULTS, freeRevisions: FREE_REVISIONS_DEFAULT });
  });

  it("saves all five settings normalised, and audits the keys but not the values", async () => {
    const saved = await service().update(owner, VALID);
    const expected = { supportEmail: "studio@secretlife.lk", whatsappNumber: "+94771234567", googleReviewUrl: "https://g.page/r/secretlife/review", quietHoursEnabled: false, freeRevisions: 3 };
    expect(saved).toEqual(expected);
    expect(await service().get(owner)).toEqual(expected);
    const [audit] = await testDb.db.select().from(auditLog).where(eq(auditLog.action, "settings.notifications_updated"));
    expect(audit?.details).toEqual({ keys: ["support_email", "whatsapp_number", "google_review_url", "quiet_hours_enabled", "free_revisions"] });
    expect(JSON.stringify(audit)).not.toContain("studio@secretlife.lk");
  });

  it("turns review requests off when the link is cleared", async () => {
    await service().update(owner, VALID);
    expect((await service().update(owner, { ...VALID, googleReviewUrl: "" })).googleReviewUrl).toBeNull();
  });

  it("refuses bad values with field errors and saves nothing", async () => {
    const bad = { supportEmail: "nope", whatsappNumber: "12", googleReviewUrl: "http://g.page/x", quietHoursEnabled: false, freeRevisions: 21 };
    expect(await fieldErrorsOf(service().update(owner, bad))).toEqual(["freeRevisions", "googleReviewUrl", "supportEmail", "whatsappNumber"]);
    await expect(service().update(owner, { ...VALID, googleReviewUrl: `https://x.lk/"><script>` })).rejects.toBeInstanceOf(ValidationError);
    await expect(service().update(owner, { ...VALID, extra: true })).rejects.toBeInstanceOf(ValidationError);
    expect(await testDb.db.select().from(settings)).toHaveLength(0);
  });

  it("falls back to the default when a stored value is malformed", async () => {
    await testDb.db.insert(settings).values({ key: "support_email", value: "not an email", updatedAt: c.ports.clock.now() });
    expect((await service().get(owner)).supportEmail).toBe(NOTIFICATION_DEFAULTS.supportEmail);
  });

  it("is for the owner only", async () => {
    await expect(service().get(anonymous)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(service().get(designer)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(service().update(anonymous, VALID)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(service().update(designer, VALID)).rejects.toBeInstanceOf(ForbiddenError);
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
    await service().update(owner, VALID);
    const order = await queueShipped();
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 1 });
    expect(c.ports.email.sent[0]).toMatchObject({ to: order.contactEmail, replyTo: "studio@secretlife.lk" });
  });
});
