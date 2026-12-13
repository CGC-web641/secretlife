import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { uploads } from "@/server/db/schema";
import { NotFoundError } from "@/server/lib/errors";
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

describe("photoZip", () => {
  it("returns a signed link per photo, in slot order, with studio file names", async () => {
    const order = await h.order();
    const ids = await h.photos(order, 3);
    const { files } = await h.c.orders.export.photoZip(h.designer, { orderId: order.id });
    expect(files.map((f) => f.fileName)).toEqual([1, 2, 3].map((slot) => `${order.number}_item1_photo${slot}.jpg`));
    expect(files.every((f) => f.url.startsWith("memory://"))).toBe(true);
    expect(files).toHaveLength(ids.length);
  });

  it("audits the batch and each download", async () => {
    const order = await h.order();
    await h.photos(order, 2);
    await h.c.orders.export.photoZip(h.owner, { orderId: order.id });
    expect((await h.audit("orders.photos_downloaded"))[0]?.details).toEqual({ number: order.number, files: 2 });
    expect(await h.audit("media.downloaded")).toHaveLength(2);
  });

  it("leaves out photos already deleted by retention", async () => {
    const order = await h.order();
    const [first] = await h.photos(order, 2);
    await testDb.db.update(uploads).set({ status: "deleted" }).where(eq(uploads.id, first ?? ""));
    const { files } = await h.c.orders.export.photoZip(h.owner, { orderId: order.id });
    expect(files.map((f) => f.fileName)).toEqual([`${order.number}_item1_photo2.jpg`]);
  });

  it("answers 404 for an unknown order", async () => {
    await expect(h.c.orders.export.photoZip(h.owner, { orderId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow(NotFoundError);
  });
});
