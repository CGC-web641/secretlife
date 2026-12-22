import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { EmailAdapter } from "@/server/adapters/email/types";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { extendDeps } from "@/server/lib/lazy-deps";
import type { Logger } from "@/server/lib/logger";
import type { Outbox } from "@/server/lib/outbox/outbox";
import type { SecretBox } from "@/server/lib/secret-box";
import { MESSAGE_CATALOG } from "./catalog";
import { DrizzleOutboxStore } from "./infra/drizzle-outbox-store";
import { JobMessageProcessor } from "./job-message-processor";
import { MessageLogService } from "./message-log.service";
import { OutboxProcessor } from "./outbox-processor";
import type { NotificationCustomers, NotificationGuard, NotificationNewsletter, NotificationOrders, NotificationProofs, NotificationSettingsSource, NotificationStaff } from "./ports";

// Public surface of the notifications module (prompt 11): delivery of outbox messages, the
// message catalogue and templates, and the owner's message log.
export { JOB_MESSAGE_TYPES, MESSAGE_CATALOG, MessageCatalog, type CatalogEntry } from "./catalog";
export { MessageLogService, MESSAGE_PAGE_SIZE } from "./message-log.service";
export { DEFAULT_BATCH, OutboxProcessor, type ProcessResult } from "./outbox-processor";
export { JobMessageProcessor, type DrainResult, type JobMessageHandler } from "./job-message-processor";
export { BACKOFF_MS, MAX_ATTEMPTS, quietHoursEnd } from "./domain/schedule";
export { alreadyRegisteredEmail, otpEmail, type OtpPurpose } from "./templates/account";
export { renderEmail, type Block, type RenderedEmail } from "./templates/email";
export type * from "./ports";

export interface NotificationsServices {
  /** Sends due outbox messages. System work (job runner, after a request). */
  readonly processor: OutboxProcessor;
  /** Owner: the message log and retries. */
  readonly messages: MessageLogService;
  /** Outbox rows that stand for work (`JOB_MESSAGE_TYPES`), drained by the jobs (prompt 12). */
  readonly jobMessages: JobMessageProcessor;
}

export interface NotificationsModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly log: Logger;
  readonly email: EmailAdapter;
  readonly outbox: Outbox;
  readonly audit: AuditLog;
  readonly secretBox: SecretBox;
  readonly appUrl: string;
  /** ADMIN_ALERT_EMAIL; null in development. */
  readonly alertEmail: string | null;
  /** From the auth module. */
  readonly guard: NotificationGuard;
  readonly staff: NotificationStaff;
  /** From the orders, customers, proofs and settings modules. */
  readonly orders: NotificationOrders;
  readonly customers: NotificationCustomers;
  readonly proofs: NotificationProofs;
  /** From the marketing module. */
  readonly newsletter: NotificationNewsletter;
  readonly settings: NotificationSettingsSource;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createNotificationsModule(deps: NotificationsModuleDeps): NotificationsServices {
  const base = extendDeps(deps, { store: new DrizzleOutboxStore(), catalog: MESSAGE_CATALOG });
  return { processor: new OutboxProcessor(base), messages: new MessageLogService(base), jobMessages: new JobMessageProcessor(base) };
}
