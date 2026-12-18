import { defineConfig } from "drizzle-kit";

/**
 * drizzle-kit config. `npm run db:generate` only reads the schema and needs no database.
 * `npm run db:migrate` reads DATABASE_URL from the shell; ask before running it against
 * any non-local database (see CLAUDE.md).
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./server/db/schema/index.ts",
  out: "./server/db/migrations",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
  strict: true,
  verbose: true,
});
