import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, consents, customers, newsletterSubscribers, outbox, settings } from "@/server/db/schema";
import type { AdminUserId, CustomerId } from "@/server/domain/ids";
import type { RequestContext } from "@/server/domain/request-context";
import { ConflictError, ForbiddenError, InternalError, RateLimitedError, UnauthorizedError, ValidationError } from "@/server/lib/errors";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { CAMPAIGN_BATCH, CONFIRM_TTL_MS, SUBSCRIBE_LIMITS } from "..";

// ADR 0030: newsletter double opt-in, unsubscribe across newsletter and account, and campaigns
// that reach each address once, within the daily limit.

let testDb: TestDb;
let c: TestContainer;
let f: Factories;
let owner: RequestContext;
const anyone = testRequestContext();
const DAYTIME = "2026-12-10T04:30:00.000Z"; // 10:00 in Colombo
const HOUR = 3_600_000;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db, { now: DAYTIME });
  f = createFactories({ db: testDb.db, random: c.ports.random, clock: c.ports.clock });
  owner = testRequestContext({ type: "admin", id: (await f.makeAdmin({ role: "owner", email: "owner@secretlife.test" })).id as AdminUserId, role: "owner" });
});

const newsletter = () => c.marketing.newsletter;
const campaigns = () => c.marketing.campaigns;
const sent = () => c.ports.email.sent;
const lastEmail = () => sent().at(-1);
const tokenFrom = (text: string | undefined, page: "confirm" | "unsubscribe") => new RegExp(`/newsletter/${page}/([^\\s]+)`).exec(text ?? "")?.[1] ?? "";
const audited = async (action: string) => testDb.db.select().from(auditLog).where(eq(auditLog.action, action));

/** Signs up and delivers the confirmation email; returns its token. */
async function signUp(email: string, rc = testRequestContext(undefined, { ip: `198.51.100.${c.ports.random.bytes(1)[0] ?? 1}` })): Promise<string> {
  await newsletter().subscribe(rc, { email });
  await c.notifications.processor.process();
  return tokenFrom(lastEmail()?.text, "confirm");
}
async function subscriber(email: string): Promise<void> {
  expect(await newsletter().confirm(anyone, await signUp(email))).toBe(true);
}
const optedIn = (email: string) => f.makeCustomer({ email, marketingConsentAt: c.ports.clock.now(), marketingConsentVersion: "2026-12-01" });

const CONTENT = { kind: "special_offers", subject: "Season sale", heading: "20% off frames", body: "First paragraph.\n\nSecond <b>one</b>.", buttonLabel: "Shop now", imageUploadId: null } as const;
const send = (content: object = CONTENT, id: string = c.ports.random.uuid()) => campaigns().send(owner, { id, content });
const runJob = () => c.jobs.runner.runJob("campaign-emails");

describe("newsletter sign-up", () => {
  it("sends one confirmation email and adds the address only once it is confirmed", async () => {
    const token = await signUp("  Nethmi@Example.test ");
    expect(sent()).toHaveLength(1);
    expect(lastEmail()).toMatchObject({ to: "nethmi@example.test", subject: "Please confirm your Secret Life subscription" });
    expect((await campaigns().overview(owner)).audience).toBe(0);
    expect(await newsletter().confirm(anyone, token)).toBe(true);
    expect(await newsletter().confirm(anyone, token)).toBe(true); // Pressing it twice is fine.
    expect(await campaigns().overview(owner)).toMatchObject({ audience: 1, subscribers: 1 });
    const [log] = await audited("newsletter.confirmed");
    expect(JSON.stringify(log)).not.toContain("nethmi");
  });

  it("answers the same for an address already on the list, without emailing it again", async () => {
    await subscriber("a@example.test");
    await expect(newsletter().subscribe(anyone, { email: "a@example.test" })).resolves.toBeUndefined();
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 0 });
  });

  it("refuses a bad address, and ignores a bot that fills in the hidden field", async () => {
    await expect(newsletter().subscribe(anyone, { email: "nope" })).rejects.toThrow(ValidationError);
    await newsletter().subscribe(anyone, { email: "bot@example.test", website: "https://spam.test" });
    expect(await testDb.db.select().from(newsletterSubscribers)).toHaveLength(0);
  });

  it("limits how often one address can be emailed", async () => {
    for (let i = 0; i < 3; i++) await newsletter().subscribe(anyone, { email: "a@example.test" });
    await expect(newsletter().subscribe(anyone, { email: "a@example.test" })).rejects.toThrow(RateLimitedError);
  });

  it("stops a flood from many connections at 30 confirmation emails a day, which order emails share a quota with", async () => {
    const from = (n: number) => newsletter().subscribe(testRequestContext(undefined, { ip: `198.51.100.${n}` }), { email: `p${n}@example.test` });
    expect(SUBSCRIBE_LIMITS.all.limit).toBe(30);
    for (let n = 1; n <= 30; n++) await from(n);
    await expect(from(31)).rejects.toThrow(RateLimitedError);
    expect(await testDb.db.select().from(newsletterSubscribers)).toHaveLength(30);
  });

  it("refuses altered, replaced and expired links", async () => {
    const first = await signUp("a@example.test");
    expect(await newsletter().confirm(anyone, first.replace(/.$/, (ch) => (ch === "0" ? "1" : "0")))).toBe(false);
    expect(await newsletter().confirm(anyone, "junk")).toBe(false);
    c.ports.clock.advance(1000);
    const second = await signUp("a@example.test");
    expect(await newsletter().confirm(anyone, first)).toBe(false);
    c.ports.clock.advance(CONFIRM_TTL_MS + 1);
    expect(await newsletter().confirm(anyone, second)).toBe(false);
  });

  it("deletes sign-ups never confirmed after 7 days, and keeps confirmed ones", async () => {
    await subscriber("kept@example.test");
    await signUp("gone@example.test");
    c.ports.clock.advance(CONFIRM_TTL_MS + 1);
    expect(await c.jobs.runner.runJob("retention")).toMatchObject({ status: "succeeded", stats: { newsletterRequests: 1 } });
    expect((await testDb.db.select().from(newsletterSubscribers)).map((s) => s.email)).toEqual(["kept@example.test"]);
  });
});

describe("unsubscribing", () => {
  it("stops the newsletter and the account's opt-in for the same address", async () => {
    await subscriber("a@example.test");
    const customer = await optedIn("a@example.test");
    await send();
    await runJob();
    const email = lastEmail();
    const token = tokenFrom(email?.text, "unsubscribe");
    expect(email?.unsubscribeUrl).toBe(`https://secretlife.test/api/newsletter/unsubscribe/${token}`);
    expect(await newsletter().unsubscribe(anyone, token)).toBe(true);
    expect(await newsletter().unsubscribe(anyone, token)).toBe(true);
    expect((await campaigns().overview(owner)).audience).toBe(0);
    expect((await testDb.db.select().from(customers).where(eq(customers.id, customer.id)))[0]?.marketingConsentAt).toBeNull();
    expect(await audited("newsletter.unsubscribed")).toHaveLength(1);
    expect(await audited("customer.consent.marketing_withdrawn")).toHaveLength(1);
    expect(await newsletter().unsubscribe(anyone, "test")).toBe(false);
  });

  it("can't be undone with the old confirmation link, only by signing up again", async () => {
    const token = await signUp("a@example.test");
    await newsletter().confirm(anyone, token);
    c.ports.clock.advance(1000);
    await c.ports.tx.run((tx) => newsletter().stopFor(tx, "a@example.test"));
    expect(await newsletter().confirm(anyone, token)).toBe(false);
    c.ports.clock.advance(1000);
    await subscriber("a@example.test");
    expect((await campaigns().overview(owner)).audience).toBe(1);
  });

  it("works from an account: turning marketing emails off also stops the newsletter", async () => {
    await subscriber("a@example.test");
    const customer = await optedIn("a@example.test");
    const rc = testRequestContext({ type: "customer", id: customer.id as CustomerId, verified: true });
    expect(await c.customers.privacy.exportData(rc)).toMatchObject({ newsletter: { unsubscribedAt: null } });
    await c.customers.privacy.setMarketingConsent(rc, false);
    expect((await campaigns().overview(owner)).audience).toBe(0);
  });

  it("withdraws the consent record of an opted-in customer", async () => {
    const customer = await f.makeCustomer({ email: "b@example.test" });
    await c.customers.privacy.setMarketingConsent(testRequestContext({ type: "customer", id: customer.id as CustomerId, verified: true }), true);
    await send();
    await runJob();
    await newsletter().unsubscribe(anyone, tokenFrom(lastEmail()?.text, "unsubscribe"));
    const rows = await testDb.db.select().from(consents).where(and(eq(consents.customerId, customer.id), eq(consents.purpose, "marketing_email")));
    expect(rows.map((r) => r.withdrawnAt !== null)).toEqual([true]);
  });
});

describe("campaigns", () => {
  it("reach subscribers and opted-in customers, each address once, and nobody else", async () => {
    await subscriber("both@example.test");
    await optedIn("both@example.test");
    await optedIn("customer@example.test");
    await f.makeCustomer({ email: "no-opt-in@example.test" });
    await f.makeCustomer({ email: "unverified@example.test", verified: false, marketingConsentAt: c.ports.clock.now(), marketingConsentVersion: "2026-12-01" });
    await signUp("unconfirmed@example.test");
    const before = sent().length;
    const campaign = await send();
    expect(campaign).toMatchObject({ recipients: 2, sent: 0, stopped: false });
    expect(await runJob()).toMatchObject({ status: "succeeded", stats: { done: 2, held: false } });
    const copies = sent().slice(before);
    expect(copies.map((m) => m.to).sort()).toEqual(["both@example.test", "customer@example.test"]);
    expect(copies[0]).toMatchObject({ subject: "Season sale", replyTo: "hello@secretlife.lk" });
    expect(copies[0]?.html).toContain("https://secretlife.test/collections/special-offers");
    expect(copies[0]?.html).toContain("Second &lt;b&gt;one&lt;/b&gt;.");
    expect((await campaigns().overview(owner)).campaigns[0]).toMatchObject({ id: campaign.id, sent: 2 });
  });

  it("queue no personal data, and log only the count", async () => {
    await subscriber("a@example.test");
    await send();
    const rows = await testDb.db.select().from(outbox).where(eq(outbox.type, "newsletter.campaign_email"));
    expect(Object.keys(rows[0]?.payload ?? {}).sort()).toEqual(["campaignId", "kind", "recipientId"]);
    expect((await audited("campaign.queued"))[0]?.details).toEqual({ kind: "special_offers", recipients: 1 });
  });

  it("are sent once even when the form is submitted twice", async () => {
    await subscriber("a@example.test");
    const id = c.ports.random.uuid();
    await send(CONTENT, id);
    expect(await send(CONTENT, id)).toMatchObject({ id, recipients: 1 });
    const before = sent().length;
    await runJob();
    await runJob();
    expect(sent()).toHaveLength(before + 1);
  });

  it("skip someone who unsubscribed after it was queued, and everyone once stopped", async () => {
    await subscriber("a@example.test");
    await subscriber("b@example.test");
    const before = sent().length;
    const first = await send();
    await c.ports.tx.run((tx) => newsletter().stopFor(tx, "a@example.test"));
    await runJob();
    expect(sent().slice(before).map((m) => m.to)).toEqual(["b@example.test"]);
    const second = await send();
    expect(await campaigns().stop(owner, { id: second.id })).toMatchObject({ stopped: true });
    await runJob();
    expect(sent()).toHaveLength(before + 1);
    await expect(campaigns().stop(owner, { id: second.id })).rejects.toThrow(ConflictError);
    expect(first.recipients).toBe(2);
  });

  it("stay under the daily limit and go on the next day", async () => {
    await testDb.db.insert(settings).values({ key: "campaign_daily_limit", value: 2, updatedAt: c.ports.clock.now(), updatedBy: "test" });
    for (const n of [1, 2, 3]) await optedIn(`c${n}@example.test`);
    await send();
    expect(await runJob()).toMatchObject({ stats: { done: 2 } });
    c.ports.clock.advance(HOUR);
    expect(await runJob()).toMatchObject({ stats: { done: 0, held: true } });
    c.ports.clock.advance(24 * HOUR);
    expect(await runJob()).toMatchObject({ stats: { done: 1 } });
    expect(CAMPAIGN_BATCH).toBeLessThanOrEqual(50);
  });

  it("wait out quiet hours and are left alone by the order-email job", async () => {
    await optedIn("a@example.test");
    await send();
    expect(await c.notifications.processor.process()).toMatchObject({ sent: 0 });
    c.ports.clock.advance(13 * HOUR); // 23:00 in Colombo
    expect(await runJob()).toMatchObject({ stats: { held: true } });
    expect(sent()).toHaveLength(0);
  });

  it("retry after a provider failure, and never alert the owner once per recipient", async () => {
    await optedIn("a@example.test");
    await send();
    const real = c.ports.email.send.bind(c.ports.email);
    c.ports.email.send = async () => { throw new InternalError("Resend responded with HTTP 429"); };
    expect(await runJob()).toMatchObject({ stats: { retrying: 1 } });
    await testDb.db.update(outbox).set({ attempts: 5, nextAttemptAt: c.ports.clock.now() });
    expect(await runJob()).toMatchObject({ stats: { dead: 1 } });
    c.ports.email.send = real;
    expect(await testDb.db.select().from(outbox).where(eq(outbox.type, "alert.outbox_dead"))).toHaveLength(0);
  });

  it("carry a library image, and refuse a customer's photo", async () => {
    await optedIn("a@example.test");
    const photo = await f.makeUpload({ purpose: "photo" });
    await expect(send({ ...CONTENT, imageUploadId: photo.id })).rejects.toThrow(ValidationError);
    const image = await f.makeUpload({ purpose: "category_image" });
    await send({ ...CONTENT, kind: "new_arrivals", imageUploadId: image.id });
    await runJob();
    expect(lastEmail()?.html).toContain(`<img src="https://images.secretlife.test/${image.key}"`);
    expect(lastEmail()?.html).toContain("https://secretlife.test/collections/new-arrivals");
  });

  it("need an audience and complete content", async () => {
    await expect(send()).rejects.toThrow(ConflictError);
    await expect(send({ ...CONTENT, subject: " " })).rejects.toThrow(ValidationError);
  });

  it("can be tested: one copy, to the owner only", async () => {
    await subscriber("a@example.test");
    const before = sent().length;
    await campaigns().sendTest(owner, CONTENT);
    expect(sent().slice(before).map((m) => m.to)).toEqual(["owner@secretlife.test"]);
  });

  it("are for the owner only", async () => {
    const designer = testRequestContext({ type: "admin", id: (await f.makeAdmin()).id as AdminUserId, role: "designer" });
    for (const [rc, error] of [[anyone, UnauthorizedError], [designer, ForbiddenError]] as const) {
      await expect(campaigns().overview(rc)).rejects.toThrow(error);
      await expect(campaigns().sendTest(rc, CONTENT)).rejects.toThrow(error);
      await expect(campaigns().send(rc, { id: c.ports.random.uuid(), content: CONTENT })).rejects.toThrow(error);
      await expect(campaigns().stop(rc, { id: c.ports.random.uuid() })).rejects.toThrow(error);
    }
  });
});

it("erasing an account removes its address from the newsletter", async () => {
  await subscriber("a@example.test");
  const passwordHash = await c.ports.hasher.hash("correct horse battery");
  const customer = await f.makeCustomer({ email: "a@example.test", passwordHash });
  await c.customers.privacy.deleteAccount(testRequestContext({ type: "customer", id: customer.id as CustomerId, verified: true }), { password: "correct horse battery", confirmation: "DELETE" });
  expect(await testDb.db.select().from(newsletterSubscribers)).toHaveLength(0);
});
