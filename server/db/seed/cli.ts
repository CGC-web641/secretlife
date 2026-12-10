import "server-only";
import { fileURLToPath } from "node:url";
import { SystemClock } from "@/server/adapters/clock";
import { CryptoRandom } from "@/server/adapters/random";
import { loadEnv } from "@/server/config/env";
import { createNeonDb } from "@/server/db/client";
import { runSeed } from "@/server/db/seed";

// `npm run db:seed`: seeds the database in DATABASE_URL (your Neon dev or staging branch).
// This script is its own composition root, so it builds the real clock, random and pool here.
// runSeed refuses APP_ENV=production before connecting to anything.

const publicDir = fileURLToPath(new URL("../../../public", import.meta.url));

async function main(): Promise<void> {
  const env = loadEnv();
  if (env.DATABASE_URL === undefined) throw new Error("DATABASE_URL is not set");
  const handle = createNeonDb(env.DATABASE_URL);
  try {
    const summary = await runSeed(
      handle.db,
      { clock: new SystemClock(), random: new CryptoRandom() },
      { appEnv: env.APP_ENV, appUrl: env.APP_URL, publicDir, print: (line) => console.log(line) },
    );
    console.log(`Seeded: ${JSON.stringify(summary)}`);
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Seed failed");
  process.exitCode = 1;
});
