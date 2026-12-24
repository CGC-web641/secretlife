import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError, UnauthorizedError } from "@/server/lib/errors";
import { BANK_DETAILS_DEFAULT } from "@/server/modules/settings";
import { orders as ordersTable } from "@/server/db/schema";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";
import { testRequestContext } from "@/tests/setup/test-container";
import { createCheckoutHarness, type CheckoutHarness } from "./checkout-harness";

let testDb: TestDb;
let h: CheckoutHarness;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  h = await createCheckoutHarness(testDb.db);
});

const order = async (paymentMethod: "card" | "bank") =>
  (await h.c.checkout.orders.createOrder(h.rc, h.input([await h.line()], { paymentMethod, neededBy: "2026-02-01" }), h.cart)).orderNumber;

describe("getOrderForCustomer", () => {
  it("returns status, items, totals and the needed-by date, with no address, email or photos", async () => {
    const number = await order("card");
    const view = await h.c.checkout.status.getOrderForCustomer(h.rc, number);
    expect(view).toEqual({
      number, paymentMethod: "card", paymentStatus: "pending", stage: "awaiting_payment",
      items: [{ productName: "Classic Photo Frame", sizeLabel: expect.any(String), colourName: expect.any(String), frameTypeName: null, qty: 1 }],
      totals: { subtotalCents: 549_000, addonsCents: 0, shippingCents: 40_000, discountCents: 0, totalCents: 589_000 },
      neededBy: "2026-02-01", bank: null, slipOrderId: null,
    });
    const json = JSON.stringify(view);
    for (const secret of ["Temple Road", "@example.test", "+9477", "uploadId", "photo"]) expect(json).not.toContain(secret);
  });

  it("shows bank details only for bank transfers, with the order number as the reference", async () => {
    const number = await order("bank");
    expect((await h.c.checkout.status.getOrderForCustomer(h.rc, number)).bank).toEqual({ ...BANK_DETAILS_DEFAULT, reference: number });
    await h.setting("bank_transfer_details", { bank: "Sampath Bank", branch: "Kandy", accountName: "Secret Life", accountNumber: "0001 2345 6789" });
    expect((await h.c.checkout.status.getOrderForCustomer(h.rc, number)).bank).toMatchObject({ bank: "Sampath Bank", accountNumber: "0001 2345 6789" });
    expect((await h.c.checkout.status.getOrderForCustomer(h.rc, await order("card"))).bank).toBeNull();
  });

  it("gives the order id for a slip upload only while a bank-transfer order is unpaid", async () => {
    const number = await order("bank");
    const [row] = (await h.orders()).filter((o) => o.number === number);
    expect((await h.c.checkout.status.getOrderForCustomer(h.rc, number)).slipOrderId).toBe(row?.id);
    await h.c.ports.db.update(ordersTable).set({ paymentStatus: "paid", stage: "new" }).where(eq(ordersTable.number, number));
    expect((await h.c.checkout.status.getOrderForCustomer(h.rc, number)).slipOrderId).toBeNull();
    expect((await h.c.checkout.status.getOrderForCustomer(h.rc, await order("card"))).slipOrderId).toBeNull();
  });

  it("answers 404 for another customer's order, a missing number and a malformed one alike", async () => {
    const number = await order("card");
    const other = await h.otherCustomer();
    for (const [rc, n] of [[other, number], [h.rc, "SL999999"], [h.rc, "not-a-number"]] as const) {
      await expect(h.c.checkout.status.getOrderForCustomer(rc, n)).rejects.toBeInstanceOf(NotFoundError);
    }
    await expect(h.c.checkout.status.getOrderForCustomer(testRequestContext(), number)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("returns the last order's phone for pre-filling checkout", async () => {
    expect(await h.c.checkout.status.lastPhone(h.rc)).toBeNull();
    await order("card");
    expect(await h.c.checkout.status.lastPhone(h.rc)).toBe("+94771234567");
  });
});
