import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "@/server/db/client";
import * as schema from "@/server/db/schema";

const migrationsFolder = fileURLToPath(new URL("../../server/db/migrations", import.meta.url));

export interface TestDb {
  readonly db: Db;
  /** Empties every table (including append-only ones) between tests. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

/**
 * A fresh in-process Postgres (PGlite) with the real migrations applied. Create one per test
 * file in `beforeAll` and call `reset()` in `beforeEach`.
 */
export async function createTestDb(): Promise<TestDb> {
  const client = new PGlite();
  const pglite = drizzle({ client, schema });
  await migrate(pglite, { migrationsFolder });
  const db: Db = pglite;

  const reset = async (): Promise<void> => {
    const { rows } = await client.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public' and tablename not like '__drizzle%'",
    );
    const tables = rows.map((row) => `"${row.tablename}"`).join(", ");
    if (tables === "") return;
    // Replica mode skips user triggers, including the audit_log append-only guard.
    await client.exec(`set session_replication_role = replica; truncate ${tables} cascade; set session_replication_role = origin;`);
  };

  return { db, reset, close: () => client.close() };
}
