import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { customers } from "@/server/db/schema";
import type { RequestContext } from "@/server/domain/request-context";
import { ForbiddenError, NotFoundError } from "@/server/lib/errors";
import { createProofsHarness, type ProofsHarness } from "@/server/modules/proofs/__tests__/proofs-harness";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 15: object-level access (security guide §5.2, §6). Every customer method that takes an
// order number, a proof token or an id is called by another signed-in customer with (a) the
// victim's real reference, (b) a random one, and (c) the attacker's own order number ± 1. Each
// must fail with 404 (or 403) and return no data, and the victim's order must not change.

let testDb: TestDb;
let h: ProofsHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createProofsHarness(testDb.db);
});

interface Victim {
  readonly orderId: string;
  readonly number: string;
  readonly token: string;
  readonly attackerNumber: string;
}

/** The victim (harness customer) has an order with a proof waiting; the attacker has one order of their own. */
async function setUp(): Promise<Victim> {
  const order = await h.order({ method: "bank", paymentStatus: "pending" });
  const sent = await h.send(order);
  const token = await h.tokenOf(sent.proofId);
  const attacker = h.other.actor;
  if (attacker.type !== "customer") throw new Error("the harness attacker is a customer");
  const [attackerRow] = await testDb.db.select().from(customers).where(eq(customers.id, attacker.id));
  if (!attackerRow) throw new Error("attacker row missing");
  const own = await h.f.makeOrder({ customer: attackerRow });
  return { orderId: order.id, number: order.number, token, attackerNumber: own.number };
}

const neighbours = (number: string): string[] => {
  const n = Number(number.slice(2));
  return [`SL${n - 1}`, `SL${n + 1}`];
};

type ByNumber = (rc: RequestContext, number: string) => Promise<unknown>;

const BY_ORDER_NUMBER: Record<string, ByNumber> = {
  "orders: my order detail": (rc, number) => h.c.orders.customerOrders.getMyOrder(rc, number),
  "checkout: order page": (rc, number) => h.c.checkout.status.getOrderForCustomer(rc, number),
  "checkout: payment status poll": (rc, number) => h.c.checkout.status.getStatus(rc, number),
  "payments: my refunds": (rc, number) => h.c.payments.customerRefunds.forMyOrder(rc, number),
  "payments: retry card payment": (rc, number) => h.c.payments.card.retryCardPayment(rc, { orderNumber: number }),
  "payments: submit bank slip": (rc, number) => h.c.payments.offline.submitBankSlip(rc, { orderNumber: number, uploadId: h.c.ports.random.uuid() }),
  "proofs: current proof": (rc, number) => h.c.proofs.decisions.currentForOrder(rc, number),
  "proofs: decide by order": (rc, number) => h.c.proofs.decisions.decideForOrder(rc, { number, decision: "approved" }),
};

async function expectRefused(attempt: Promise<unknown>): Promise<void> {
  const error: unknown = await attempt.then(
    (data: unknown) => ({ leaked: data }),
    (e: unknown) => e,
  );
  expect(error instanceof NotFoundError || error instanceof ForbiddenError, `expected 404/403, got ${JSON.stringify(error)}`).toBe(true);
}

describe.each(Object.entries(BY_ORDER_NUMBER))("%s", (_name, call) => {
  it("refuses another customer's order number", async () => {
    const v = await setUp();
    await expectRefused(call(h.other, v.number));
  });

  it("refuses an order number that doesn't exist", async () => {
    await setUp();
    await expectRefused(call(h.other, "SL999999999"));
  });

  it("refuses the attacker's own number ± 1 (sequential guessing)", async () => {
    const v = await setUp();
    for (const guess of neighbours(v.attackerNumber)) {
      if (guess === v.attackerNumber) continue;
      await expectRefused(call(h.other, guess));
    }
  });
});

describe("proof links (tokens)", () => {
  it("refuses another customer's real proof token, to view or to decide", async () => {
    const v = await setUp();
    await expectRefused(h.c.proofs.decisions.viewByToken(h.other, v.token));
    await expectRefused(h.c.proofs.decisions.decideByToken(h.other, { token: v.token, decision: "approved" }));
  });

  it("refuses a random, well-formed token and a malformed one the same way", async () => {
    await setUp();
    const random = Buffer.from(h.c.ports.random.bytes(32)).toString("base64url");
    await expectRefused(h.c.proofs.decisions.viewByToken(h.customer, random));
    await expectRefused(h.c.proofs.decisions.viewByToken(h.customer, "../../etc/passwd"));
  });

  it("still works for the owning customer (the refusals above are about ownership, not a broken lookup)", async () => {
    const v = await setUp();
    await expect(h.c.proofs.decisions.viewByToken(h.customer, v.token)).resolves.toMatchObject({ orderNumber: v.number });
  });
});

describe("nothing changes after the attempts", () => {
  it("leaves the victim's order and proof exactly as they were", async () => {
    const v = await setUp();
    const before = JSON.stringify([await h.orderRow(v.orderId), await h.proofRows(v.orderId)]);
    for (const call of Object.values(BY_ORDER_NUMBER)) await call(h.other, v.number).catch(() => undefined);
    await h.c.proofs.decisions.decideByToken(h.other, { token: v.token, decision: "approved" }).catch(() => undefined);
    expect(JSON.stringify([await h.orderRow(v.orderId), await h.proofRows(v.orderId)])).toBe(before);
  });
});

describe("staff lookups by id", () => {
  it("answers 404 for a random order id instead of an empty record", async () => {
    await setUp();
    await expectRefused(h.c.orders.query.get(h.owner, { orderId: h.c.ports.random.uuid() }));
    await expectRefused(h.c.customers.admin.get(h.owner, { customerId: h.c.ports.random.uuid() }));
  });
});
