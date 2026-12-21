import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, UnauthorizedError } from "@/server/lib/errors";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { createOrdersHarness, type OrdersHarness } from "./orders-harness";

let testDb: TestDb;
let h: OrdersHarness;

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

type Call = (rc: RequestContext, orderId: string) => Promise<unknown>;

/** Every staff orders method, with a valid input, so only the actor decides the outcome. */
const METHODS: Record<string, { readonly call: Call; readonly ownerOnly: boolean }> = {
  list: { call: (rc) => h.c.orders.query.list(rc, { stage: "new" }), ownerOnly: false },
  get: { call: (rc, orderId) => h.c.orders.query.get(rc, { orderId }), ownerOnly: false },
  overview: { call: (rc) => h.c.orders.query.overview(rc), ownerOnly: false },
  startDesign: { call: (rc, orderId) => h.c.orders.workflow.startDesign(rc, { orderId }), ownerOnly: false },
  recordChangesRequested: { call: (rc, orderId) => h.c.orders.workflow.recordChangesRequested(rc, { orderId, note: "Brighter background please" }), ownerOnly: false },
  recordApprovalReceived: { call: (rc, orderId) => h.c.orders.workflow.recordApprovalReceived(rc, { orderId, evidenceNote: "Approved on WhatsApp" }), ownerOnly: false },
  toggleProductionCheck: { call: (rc, orderId) => h.c.orders.workflow.toggleProductionCheck(rc, { orderId, step: "printed", done: true }), ownerOnly: false },
  addInternalNote: { call: (rc, orderId) => h.c.orders.workflow.addInternalNote(rc, { orderId, text: "note" }), ownerOnly: false },
  markReady: { call: (rc, orderId) => h.c.orders.shipping.markReady(rc, { orderId }), ownerOnly: false },
  ship: { call: (rc, orderId) => h.c.orders.shipping.ship(rc, { orderId, courier: "Domex", tracking: "DX123456", notifyCustomer: false }), ownerOnly: false },
  photoZip: { call: (rc, orderId) => h.c.orders.export.photoZip(rc, { orderId }), ownerOnly: false },
  cancel: { call: (rc, orderId) => h.c.orders.workflow.cancel(rc, { orderId, reason: "Customer asked" }), ownerOnly: true },
  exportCsv: { call: (rc) => h.c.orders.export.exportCsv(rc, { from: "2026-12-01", to: "2026-12-31" }), ownerOnly: true },
};

describe.each(Object.entries(METHODS))("%s", (_name, { call, ownerOnly }) => {
  it("answers 401 to anyone not signed in as staff, customers included", async () => {
    const order = await h.order();
    await expect(call(h.anonymous, order.id)).rejects.toThrow(UnauthorizedError);
    await expect(call(h.customer, order.id)).rejects.toThrow(UnauthorizedError);
  });

  it(ownerOnly ? "answers 403 to a designer" : "lets a designer through the role check", async () => {
    const order = await h.order();
    const attempt = call(h.designer, order.id);
    if (ownerOnly) await expect(attempt).rejects.toThrow(ForbiddenError);
    else await attempt.catch((error: unknown) => expect(error).not.toBeInstanceOf(ForbiddenError));
  });

  it("lets the owner through the role check", async () => {
    const order = await h.order();
    await call(h.owner, order.id).catch((error: unknown) => {
      expect(error).not.toBeInstanceOf(ForbiddenError);
      expect(error).not.toBeInstanceOf(UnauthorizedError);
    });
  });
});
