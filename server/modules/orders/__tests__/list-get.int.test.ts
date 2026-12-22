import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { orders, orderEvents } from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createOrdersHarness, type OrdersHarness } from "./orders-harness";

let testDb: TestDb;
let h: OrdersHarness;
const DAY = 24 * 60 * 60_000;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createOrdersHarness(testDb.db);
});

const list = (input: Record<string, unknown>, rc = h.owner) => h.c.orders.query.list(rc, { stage: "new", ...input });
const numbers = async (input: Record<string, unknown>) => (await list(input)).items.map((o) => o.number);

describe("list", () => {
  it("filters by stage and counts every stage for the tabs", async () => {
    await h.order();
    await h.order();
    await h.order({ stage: "designing" });
    await h.order({ stage: "cancelled" });
    const page = await list({});
    expect(page.items).toHaveLength(2);
    expect(page.counts).toEqual({ awaiting_payment: 0, new: 2, designing: 1, proof_sent: 0, production: 0, ready_to_ship: 0, shipped: 0, cancelled: 1 });
  });

  it("searches number, name, phone in any format and city", async () => {
    const a = await h.order({ contactName: "Ishara Fernando", city: "Kandy", phone: "+94719876543" });
    const b = await h.order({ contactName: "Dilini Silva", city: "Galle", phone: "+94765551212" });
    expect(await numbers({ q: a.number })).toEqual([a.number]);
    expect(await numbers({ q: "ishara" })).toEqual([a.number]);
    expect(await numbers({ q: "galle" })).toEqual([b.number]);
    for (const phone of ["071 987 6543", "0719876543", "+94 71 987 6543", "9876543"]) expect(await numbers({ q: phone })).toEqual([a.number]);
    expect(await numbers({ q: "50%_" })).toEqual([]);
    expect((await list({ q: "Kandy" })).counts.new).toBe(1);
  });

  it("sorts by needed-by date with undated orders last, then oldest first", async () => {
    const undatedOld = await h.order();
    h.c.ports.clock.advance(60_000);
    const late = await h.order({ neededBy: "2026-12-20" });
    const soon = await h.order({ neededBy: "2026-12-12" });
    const undatedNew = await h.order();
    expect(await numbers({})).toEqual([soon.number, late.number, undatedOld.number, undatedNew.number]);
  });

  it("pages with a stable cursor across dated and undated orders", async () => {
    const made = [];
    for (const neededBy of ["2026-12-15", null, "2026-12-12", null, "2026-12-15"]) {
      made.push(await h.order(neededBy ? { neededBy } : {}));
      h.c.ports.clock.advance(1000);
    }
    const all = await numbers({ limit: 100 });
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ limit: 2, ...(cursor ? { cursor } : {}) });
      seen.push(...page.items.map((o) => o.number));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toEqual(all);
    expect(new Set(seen).size).toBe(made.length);
  });

  it("filters by needed-before date", async () => {
    const soon = await h.order({ neededBy: "2026-12-12" });
    await h.order({ neededBy: "2026-12-30" });
    await h.order();
    expect(await numbers({ neededBefore: "2026-12-14" })).toEqual([soon.number]);
  });

  it("refuses a cursor it didn't make", async () => {
    await expect(list({ cursor: "not-a-cursor" })).rejects.toThrow(ValidationError);
  });

  it("offers each role only its transitions", async () => {
    await h.order();
    expect((await list({}, h.owner)).items[0]?.allowedNextStages).toEqual(["designing", "cancelled"]);
    expect((await list({}, h.designer)).items[0]?.allowedNextStages).toEqual(["designing"]);
  });
});

describe("get", () => {
  it("returns the full staff view: items, photos with thumbnails, add-ons, payment, checks, timeline", async () => {
    const order = await h.order({ stage: "production", giftMessage: "Happy anniversary", occasion: "Anniversary" });
    await h.photos(order, 2);
    await h.tick(order.id, ["printed"]);
    await h.c.orders.workflow.addInternalNote(h.designer, { orderId: order.id, text: "Use the warmer frame" });
    const view = await h.c.orders.query.get(h.owner, { orderId: order.id });
    expect(view).toMatchObject({
      number: order.number, stage: "production", occasion: "Anniversary", giftMessage: "Happy anniversary", personalDataMasked: false,
      customer: { name: "Nethmi Perera", phone: "+94771234567" }, shipping: { address: "45/2, Temple Road", city: "Nugegoda" },
      payment: { totalCents: order.totalCents }, shipment: null, allowedNextStages: ["ready_to_ship", "shipped", "cancelled"],
      couriers: expect.arrayContaining(["Koombiyo"]),
    });
    expect(view.items[0]?.photos.map((p) => [p.slot, p.fileName])).toEqual([[1, `${order.number}_item1_photo1.jpg`], [2, `${order.number}_item1_photo2.jpg`]]);
    expect(view.items[0]?.photos[0]?.thumbUrl).toMatch(/^memory:\/\/private\/test\/thumb-/);
    expect(view.productionChecks).toEqual([
      { step: "printed", done: true, doneAt: h.c.ports.clock.now().toISOString() },
      { step: "framed", done: false, doneAt: null }, { step: "quality_checked", done: false, doneAt: null }, { step: "packed", done: false, doneAt: null },
    ]);
    expect(view.timeline).toEqual([expect.objectContaining({ type: "note", text: "Use the warmer frame", actorType: "admin" })]);
  });

  it("shows a missing thumbnail as null instead of failing", async () => {
    const order = await h.order();
    const [photo] = await h.photos(order, 1);
    await h.c.ports.db.update((await import("@/server/db/schema")).uploads).set({ status: "deleted" }).where(eq((await import("@/server/db/schema")).uploads.id, photo ?? ""));
    expect((await h.c.orders.query.get(h.owner, { orderId: order.id })).items[0]?.photos[0]?.thumbUrl).toBeNull();
  });

  it("shows designers the customer's details in the studio stages and for 30 days after shipping", async () => {
    const working = await h.order({ stage: "designing" });
    expect(await h.c.orders.query.get(h.designer, { orderId: working.id })).toMatchObject({ personalDataMasked: false, customer: { phone: "+94771234567" } });
    const shipped = await h.order({ stage: "shipped" });
    await h.f.makeAdmin(); // unrelated row, keeps ids apart
    await testDb.db.insert((await import("@/server/db/schema")).shipments).values({ id: h.c.ports.random.uuid(), orderId: shipped.id, courier: "Domex", tracking: "DX123456", shippedAt: h.c.ports.clock.now(), shippedBy: h.ownerId });
    h.c.ports.clock.advance(29 * DAY);
    expect((await h.c.orders.query.get(h.designer, { orderId: shipped.id })).personalDataMasked).toBe(false);
    h.c.ports.clock.advance(2 * DAY);
    const old = await h.c.orders.query.get(h.designer, { orderId: shipped.id });
    expect(old).toMatchObject({ personalDataMasked: true, customerName: "Nethmi P.", customer: { name: "Nethmi P.", email: "Hidden", phone: "•••• 67" }, shipping: { address: "Hidden", apartment: null, postalCode: null, city: "Nugegoda" } });
    expect(JSON.stringify(old)).not.toContain("Temple Road");
    expect((await h.c.orders.query.get(h.owner, { orderId: shipped.id })).personalDataMasked).toBe(false);
  });

  it("masks unpaid and cancelled orders for designers", async () => {
    const unpaid = await h.order({ stage: "awaiting_payment", paymentStatus: "pending" });
    const cancelled = await h.order({ stage: "cancelled" });
    for (const order of [unpaid, cancelled]) expect((await h.c.orders.query.get(h.designer, { orderId: order.id })).personalDataMasked).toBe(true);
    expect((await list({ stage: "cancelled" }, h.designer)).items[0]?.customerName).toBe("Nethmi P.");
  });

  it("answers 404 for an unknown order", async () => {
    await expect(h.c.orders.query.get(h.owner, { orderId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow(NotFoundError);
    await expect(h.c.orders.query.get(h.owner, { orderId: "nope" })).rejects.toThrow(ValidationError);
  });
});

describe("overview", () => {
  it("counts orders per stage and lists open deadlines, soonest first", async () => {
    const soon = await h.order({ neededBy: "2026-12-11", occasion: "Birthday" });
    const later = await h.order({ stage: "production", neededBy: "2026-12-18" });
    await h.order({ stage: "shipped", neededBy: "2026-12-11" });
    await h.order();
    const overview = await h.c.orders.query.overview(h.designer);
    expect(overview.counts).toMatchObject({ new: 2, production: 1, shipped: 1 });
    expect(overview.today).toBe("2026-12-10");
    expect(overview.deadlines.map((d) => d.number)).toEqual([soon.number, later.number]);
    expect(overview.deadlines[0]).toMatchObject({ customerName: "Nethmi Perera", occasion: "Birthday", stage: "new", neededBy: "2026-12-11" });
  });
});

describe("internal notes and the production checklist", () => {
  it("adds a note as an order event of type note", async () => {
    const order = await h.order();
    const note = await h.c.orders.workflow.addInternalNote(h.designer, { orderId: order.id, text: "Call before 5pm" });
    expect(note).toMatchObject({ type: "note", text: "Call before 5pm" });
    const [row] = await testDb.db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id));
    expect(row).toMatchObject({ id: note.id, type: "note", data: { text: "Call before 5pm" } });
    expect(await h.audit("order.note_added")).toHaveLength(1);
  });

  it("ticks and unticks production steps, only in production", async () => {
    const order = await h.order({ stage: "production" });
    await h.c.orders.workflow.toggleProductionCheck(h.designer, { orderId: order.id, step: "framed", done: true });
    await h.c.orders.workflow.toggleProductionCheck(h.designer, { orderId: order.id, step: "framed", done: true });
    expect((await h.c.orders.query.get(h.owner, { orderId: order.id })).productionChecks.find((c) => c.step === "framed")?.done).toBe(true);
    h.c.ports.clock.advance(1000);
    await h.c.orders.workflow.toggleProductionCheck(h.designer, { orderId: order.id, step: "framed", done: false });
    expect((await h.c.orders.query.get(h.owner, { orderId: order.id })).productionChecks.every((c) => !c.done)).toBe(true);
    expect((await h.events(order.id)).map((e) => e.data["done"])).toEqual([true, false]);
    await testDb.db.update(orders).set({ stage: "shipped" }).where(eq(orders.id, order.id));
    await expect(h.c.orders.workflow.toggleProductionCheck(h.designer, { orderId: order.id, step: "packed", done: true })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
