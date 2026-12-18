import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { outbox } from "@/server/db/schema";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

let testDb: TestDb;
let c: TestContainer;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db);
});

describe("DrizzleOutbox", () => {
  it("queues a pending message due now", async () => {
    await c.ports.tx.run((tx) => c.ports.outbox.enqueue(tx, { type: "email.order_confirmation", payload: { orderId: "o-1" } }));
    const [row] = await testDb.db.select().from(outbox);
    expect(row).toMatchObject({
      type: "email.order_confirmation",
      payload: { orderId: "o-1" },
      status: "pending",
      attempts: 0,
      nextAttemptAt: c.ports.clock.now(),
      dedupeKey: null,
    });
  });

  it("honours notBefore for delayed messages", async () => {
    const later = new Date(c.ports.clock.now().getTime() + 86_400_000);
    await c.ports.tx.run((tx) => c.ports.outbox.enqueue(tx, { type: "email.proof_reminder", payload: {}, notBefore: later }));
    const [row] = await testDb.db.select().from(outbox);
    expect(row?.nextAttemptAt).toEqual(later);
  });

  it("ignores a second message with the same dedupe key", async () => {
    const message = { type: "email.order_confirmation", payload: { orderId: "o-1" }, dedupeKey: "confirm:o-1" };
    await c.ports.tx.run((tx) => c.ports.outbox.enqueue(tx, message));
    await c.ports.tx.run((tx) => c.ports.outbox.enqueue(tx, message));
    await expect(testDb.db.select().from(outbox)).resolves.toHaveLength(1);
  });

  it("sends nothing when the business transaction rolls back", async () => {
    await expect(
      c.ports.tx.run(async (tx) => {
        await c.ports.outbox.enqueue(tx, { type: "email.order_confirmation", payload: {} });
        throw new Error("payment amount mismatch");
      }),
    ).rejects.toThrow();
    await expect(testDb.db.select().from(outbox)).resolves.toHaveLength(0);
  });
});
