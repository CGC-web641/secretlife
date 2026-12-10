import "server-only";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadEnv } from "@/server/config/env";
import { createNeonDb } from "@/server/db/client";
import { MigrationJournal, runSmoke } from "./smoke";

// `npm run db:smoke`: connects to DATABASE_URL with the app's own Neon client, runs `select 1`,
// and prints the Postgres version and the applied migrations. Read-only. It never prints the
// connection string, host or user: errors are reduced to their message.

const journalPath = fileURLToPath(new URL("../migrations/meta/_journal.json", import.meta.url));

async function main(): Promise<void> {
  const env = loadEnv();
  if (env.DATABASE_URL === undefined) throw new Error("DATABASE_URL is not set (see docs/dev-setup-neon.md)");
  const journal = MigrationJournal.parse(JSON.parse(readFileSync(journalPath, "utf8")));
  const handle = createNeonDb(env.DATABASE_URL);
  try {
    const report = await runSmoke(handle.db, journal);
    console.log("select 1: ok");
    console.log(`Postgres: ${report.serverVersion}`);
    console.log(`Applied migrations (${report.applied.length}):`);
    for (const migration of report.applied) console.log(`  ${migration.tag}  ${migration.appliedAt.toISOString()}`);
    if (report.applied.length === 0) console.log("  none: run `npm run db:migrate`");
    if (report.pending.length > 0) console.log(`Pending: ${report.pending.join(", ")}`);
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  // Driver errors can quote the host; print only a generic line plus the error class.
  const kind = error instanceof Error ? error.name : "Error";
  const safe = error instanceof Error && error.message.startsWith("DATABASE_URL") ? error.message : "could not query the database";
  console.error(`db:smoke failed (${kind}): ${safe}`);
  process.exitCode = 1;
});
