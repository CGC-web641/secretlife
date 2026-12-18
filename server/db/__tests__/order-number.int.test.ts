import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { SeededRandom } from "@/server/adapters/random";
import { DrizzleTransactionManager } from "@/server/db/transaction";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// No reset between tests here: the sequence is the subject, and TRUNCATE doesn't restart it.
describe("order numbers", () => {
  let testDb: TestDb;
  let f: Factories;

  beforeAll(async () => {
    testDb = await createTestDb();
    f = createFactories({ db: testDb.db, random: new SeededRandom(3), clock: new FakeClock("2026-12-10T00:00:00Z") });
  });

  afterAll(async () => {
    await testDb.close();
  });

  const numberOf = (n: string): number => Number(n.slice(2));

  it("starts at SL2052", async () => {
    expect((await f.makeOrder()).number).toBe("SL2052");
  });

  it("increases and never repeats", async () => {
    const numbers = [];
    for (let i = 0; i < 5; i++) numbers.push((await f.makeOrder()).number);
    expect(numbers).toEqual(["SL2053", "SL2054", "SL2055", "SL2056", "SL2057"]);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("is not reused after a rolled-back transaction (a gap is acceptable)", async () => {
    const before = numberOf((await f.makeOrder()).number);
    const tx = new DrizzleTransactionManager(testDb.db);
    await expect(
      tx.run(async (t) => {
        await createFactories({ db: t, random: new SeededRandom(4), clock: new FakeClock() }).makeOrder();
        throw new Error("roll back");
      }),
    ).rejects.toThrow("roll back");

    const after = numberOf((await f.makeOrder()).number);

    expect(after).toBeGreaterThan(before + 1);
  });
});
