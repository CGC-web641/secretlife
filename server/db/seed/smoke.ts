import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/server/db/client";

/** The parts of drizzle-kit's `meta/_journal.json` the smoke check needs. */
export const MigrationJournal = z.object({
  entries: z.array(z.object({ tag: z.string(), when: z.number() })),
});
export type MigrationJournal = z.infer<typeof MigrationJournal>;

export interface AppliedMigration {
  /** The journal tag (file name without .sql), or `unknown` when this checkout doesn't have it. */
  readonly tag: string;
  readonly appliedAt: Date;
}

export interface SmokeReport {
  readonly serverVersion: string;
  readonly applied: readonly AppliedMigration[];
  /** Journal entries the database hasn't applied yet, in order. */
  readonly pending: readonly string[];
}

const Row = z.record(z.string(), z.unknown());
const Rows = z.object({ rows: z.array(Row) });

/** Works with both drivers: Neon and PGlite results both carry `rows`. */
async function query(db: Db, statement: ReturnType<typeof sql>): Promise<Record<string, unknown>[]> {
  return Rows.parse(await db.execute(statement)).rows;
}

/**
 * Read-only connectivity check: `select 1`, the server version and the migrations drizzle has
 * recorded. Returns nothing that identifies the server (no host, user or connection string).
 */
export async function runSmoke(db: Db, journal: MigrationJournal): Promise<SmokeReport> {
  const [probe] = await query(db, sql`select 1 as ok`);
  if (Number(probe?.ok) !== 1) throw new Error("select 1 did not return 1");

  const [version] = await query(db, sql`show server_version`);
  const serverVersion = String(version?.server_version ?? "unknown");

  const [table] = await query(db, sql`select to_regclass('drizzle.__drizzle_migrations') is not null as present`);
  const rows = table?.present === true
    ? await query(db, sql`select created_at from drizzle.__drizzle_migrations order by created_at`)
    : [];

  const tagByWhen = new Map(journal.entries.map((entry) => [entry.when, entry.tag]));
  const applied = rows.map((row) => {
    const when = Number(row.created_at);
    return { tag: tagByWhen.get(when) ?? "unknown", appliedAt: new Date(when) };
  });
  const appliedTags = new Set(applied.map((migration) => migration.tag));
  const pending = journal.entries.map((entry) => entry.tag).filter((tag) => !appliedTags.has(tag));
  return { serverVersion, applied, pending };
}
