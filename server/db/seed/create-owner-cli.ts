import "server-only";
import { parseArgs } from "node:util";
import { SystemClock } from "@/server/adapters/clock";
import { CryptoRandom } from "@/server/adapters/random";
import { PostgresRateLimiter } from "@/server/adapters/rate-limit/postgres";
import { loadEnv } from "@/server/config/env";
import { createNeonDb } from "@/server/db/client";
import { DrizzleTransactionManager } from "@/server/db/transaction";
import { DrizzleAuditLog } from "@/server/lib/audit/infra/drizzle-audit-log.repository";
import { DrizzleOutbox } from "@/server/lib/outbox/infra/drizzle-outbox.repository";
import { AesGcmSecretBox } from "@/server/lib/secret-box";
import { createAuthModule, InviteInput } from "@/server/modules/auth";
import { createPasswordHasher } from "@/server/modules/identity-shared";

// `npm run admin:create-owner -- --email owner@example.lk --name "Shop Owner"`
// First-run only: invites the first owner of a fresh database and prints one invite link
// (valid 48 h). Refuses when any owner already exists. Run it once against production,
// with DATABASE_URL, APP_URL and AUTH_ENCRYPTION_KEY set in the shell; never commit them.
// This script is its own composition root, like the seed CLI.

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { email: { type: "string" }, name: { type: "string" } } });
  const input = InviteInput.omit({ role: true }).parse({ email: values.email, name: values.name });
  const env = loadEnv();
  if (!env.DATABASE_URL || !env.AUTH_ENCRYPTION_KEY) throw new Error("DATABASE_URL and AUTH_ENCRYPTION_KEY must be set");
  const handle = createNeonDb(env.DATABASE_URL);
  try {
    const clock = new SystemClock();
    const random = new CryptoRandom();
    const auth = createAuthModule({
      db: handle.db, tx: new DrizzleTransactionManager(handle.db), clock, random,
      rateLimiter: new PostgresRateLimiter(handle.db, clock), audit: new DrizzleAuditLog(clock, random),
      outbox: new DrizzleOutbox(clock, random), secretBox: new AesGcmSecretBox(env.AUTH_ENCRYPTION_KEY, random),
      hasher: createPasswordHasher(random),
    });
    const rc = { actor: { type: "system", job: "admin:create-owner" }, requestId: random.uuid() } as const;
    const { inviteToken } = await auth.onboarding.bootstrapOwner(rc, input);
    // The link is a secret: shown once to the operator on their own terminal, never logged.
    console.log(`Owner invited. Open this link within 48 hours to set a password and 2FA:\n${env.APP_URL}/admin/invite/${inviteToken}`);
  } finally {
    await handle.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not create the owner");
  process.exitCode = 1;
});
