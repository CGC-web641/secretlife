import "server-only";
import { Pool } from "@neondatabase/serverless";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import * as schema from "@/server/db/schema";

export type Schema = typeof schema;

/** Driver-agnostic Drizzle handle: Neon in production, PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT, Schema>;
export type Tx = PgTransaction<PgQueryResultHKT, Schema, ExtractTablesWithRelations<Schema>>;
/** Repositories accept either, so reads can run inside or outside a transaction. */
export type DbOrTx = Db | Tx;

export interface DbHandle {
  readonly db: Db;
  close(): Promise<void>;
}

/**
 * Opens a Neon pool over WebSockets (supports transactions). On Workers a pool must not be
 * shared between requests, so the container creates one per request and closes it after.
 */
export function createNeonDb(connectionString: string): DbHandle {
  const pool = new Pool({ connectionString });
  const db: Db = drizzle({ client: pool, schema });
  return { db, close: () => pool.end() };
}
