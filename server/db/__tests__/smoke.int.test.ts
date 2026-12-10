import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { MigrationJournal, runSmoke } from "@/server/db/seed/smoke";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

const journalPath = fileURLToPath(new URL("../migrations/meta/_journal.json", import.meta.url));
const journal = MigrationJournal.parse(JSON.parse(readFileSync(journalPath, "utf8")));

describe("db smoke check", () => {
  let migrated: TestDb;

  beforeAll(async () => {
    migrated = await createTestDb();
  });

  afterAll(async () => {
    await migrated.close();
  });

  it("reports the server version and every journal migration as applied, in order", async () => {
    const report = await runSmoke(migrated.db, journal);
    expect(report.serverVersion).toMatch(/^\d+/);
    expect(report.applied.map((migration) => migration.tag)).toEqual(journal.entries.map((entry) => entry.tag));
    expect(report.pending).toEqual([]);
  });

  it("reports nothing applied on an empty database, and all migrations pending", async () => {
    const client = new PGlite();
    try {
      const db: Db = drizzle({ client, schema });
      const report = await runSmoke(db, journal);
      expect(report.applied).toEqual([]);
      expect(report.pending).toEqual(journal.entries.map((entry) => entry.tag));
    } finally {
      await client.close();
    }
  });

  it("labels a migration this checkout doesn't know as unknown", async () => {
    const report = await runSmoke(migrated.db, { entries: journal.entries.slice(1) });
    expect(report.applied[0]?.tag).toBe("unknown");
    expect(report.pending).toEqual([]);
  });

  it("never includes connection details in the report", async () => {
    const report = await runSmoke(migrated.db, journal);
    expect(JSON.stringify(report)).not.toMatch(/postgres(ql)?:\/\/|password|host/i);
  });
});
