import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { auditLog, settings } from "@/server/db/schema";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const journalPath = fileURLToPath(new URL("../../../server/db/migrations/meta/_journal.json", import.meta.url));
const NOW = new Date("2026-12-10T00:00:00Z");

async function count(testDb: TestDb, table: typeof auditLog | typeof settings): Promise<number> {
  const [row] = await testDb.db.select({ n: sql<number>`count(*)::int` }).from(table);
  return row?.n ?? -1;
}

async function writeOneOfEach(testDb: TestDb, key: string): Promise<void> {
  await testDb.db.insert(settings).values({ key, value: true, updatedAt: NOW });
  await testDb.db.insert(auditLog).values({
    id: crypto.randomUUID(),
    occurredAt: NOW,
    actorType: "system",
    action: "harness.check",
    entityType: "harness",
    requestId: "req-harness",
  });
}

describe("test database harness", () => {
  let first: TestDb;
  let second: TestDb;

  beforeAll(async () => {
    [first, second] = await Promise.all([createTestDb(), createTestDb()]);
  });

  afterAll(async () => {
    await Promise.all([first.close(), second.close()]);
  });

  it("applies every committed migration", async () => {
    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as { entries: unknown[] };
    const result: unknown = await first.db.execute(sql`select count(*)::int as n from drizzle.__drizzle_migrations`);
    const applied = z.object({ rows: z.tuple([z.object({ n: z.number() })]) }).parse(result);
    expect(applied.rows[0].n).toBe(journal.entries.length);
  });

  it("empties every table on reset, including the append-only audit_log", async () => {
    await writeOneOfEach(first, "reset_check");
    await first.reset();
    expect(await count(first, settings)).toBe(0);
    expect(await count(first, auditLog)).toBe(0);
  });

  it("keeps the append-only trigger active after a reset", async () => {
    await first.reset();
    await writeOneOfEach(first, "trigger_check");
    // Drizzle wraps the driver error; the trigger's message is on `cause`.
    await expect(first.db.delete(auditLog)).rejects.toMatchObject({
      cause: { message: expect.stringMatching(/append-only/) as unknown },
    });
  });

  it("gives each database its own state, so test files never share data", async () => {
    await first.reset();
    await second.reset();
    await writeOneOfEach(first, "isolation_check");
    expect(await count(first, settings)).toBe(1);
    expect(await count(second, settings)).toBe(0);
  });
});
