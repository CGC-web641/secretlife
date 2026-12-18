import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { EmailAdapter } from "@/server/adapters/email/types";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { sha256Hex } from "@/server/lib/crypto";
import type { Outbox } from "@/server/lib/outbox/outbox";
import type { PasswordHasher } from "@/server/modules/identity-shared";
import type { CustomerSessionManager } from "./customer-session-manager";
import type { OtpService } from "./otp.service";
import type { PendingVerification } from "./pending-verification";
import type { CustomerRepository } from "./ports";

/** Ports and collaborators shared by the customer auth services. */
export interface CustomerAuthDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly email: EmailAdapter;
  readonly hasher: PasswordHasher;
  readonly customers: CustomerRepository;
  readonly sessions: CustomerSessionManager;
  readonly otp: OtpService;
  readonly pending: PendingVerification;
}

/** A stable, non-reversible reference to an email for audit rows (never the email itself). */
export function customerEmailFingerprint(email: string): Promise<string> {
  return sha256Hex(`customer-email:${email.trim().toLowerCase()}`);
}
