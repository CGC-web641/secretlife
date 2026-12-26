import "server-only";
import type { CacheInvalidator, ResultCache } from "@/server/adapters/cache/types";
import type { Clock } from "@/server/adapters/clock";
import type { EdgeLimiter } from "@/server/adapters/edge-limit/types";
import type { EmailAdapter } from "@/server/adapters/email/types";
import type { HumanVerifier } from "@/server/adapters/human-check/types";
import type { ImageProcessor } from "@/server/adapters/image/types";
import type { PayHereClient } from "@/server/adapters/payhere/types";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import type { SecurityCounters } from "@/server/adapters/security-counters/buffer";
import type { StorageAdapter } from "@/server/adapters/storage/types";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import type { Hmac } from "@/server/lib/hmac";
import type { Logger } from "@/server/lib/logger";
import type { BulkOutbox, Outbox } from "@/server/lib/outbox/outbox";
import type { PublicAssetUrls } from "@/server/lib/public-asset-url";
import type { SecretBox } from "@/server/lib/secret-box";
import type { AuditServices } from "@/server/modules/audit";
import type { AuthServices } from "@/server/modules/auth";
import type { CatalogServices } from "@/server/modules/catalog";
import type { CheckoutServices } from "@/server/modules/checkout";
import type { CustomersServices } from "@/server/modules/customers";
import type { DashboardServices } from "@/server/modules/dashboard";
import type { HealthService } from "@/server/modules/health";
import type { SecurityServices } from "@/server/modules/security";
import type { SeoServices } from "@/server/modules/seo";
import type { JobsServices } from "@/server/modules/jobs";
import type { PasswordHasher } from "@/server/modules/identity-shared";
import type { MarketingServices } from "@/server/modules/marketing";
import type { ReviewsServices } from "@/server/modules/reviews";
import type { NotificationsServices } from "@/server/modules/notifications";
import type { OrdersServices } from "@/server/modules/orders";
import type { PaymentsServices, PayHereConfig } from "@/server/modules/payments";
import type { PricingServices } from "@/server/modules/pricing";
import type { ProofsServices } from "@/server/modules/proofs";
import type { SettingsServices } from "@/server/modules/settings";
import type { UploadsServices } from "@/server/modules/uploads";

// The composition root's types (split from container.ts to keep each file small).

/** Everything services may depend on. Services receive only the ports they need. */
export interface Ports {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly log: Logger;
  readonly storage: StorageAdapter;
  readonly image: ImageProcessor;
  readonly email: EmailAdapter;
  readonly payhere: PayHereClient;
  /** PayHere merchant settings (server-only); null when not configured (local development). */
  readonly payhereConfig: PayHereConfig | null;
  /** False when PAYHERE_MODE=disabled: checkout offers no card option and rejects "card". */
  readonly cardPaymentsEnabled: boolean;
  /** Exact Postgres counters for sensitive actions (per account, email, order); not flood control. */
  readonly rateLimiter: RateLimiter;
  /** Workers Rate Limiting bindings: per-IP flood control before any database work (guide §10). */
  readonly edgeLimiter: EdgeLimiter;
  /** In-memory security event counts, flushed to the database at most once a minute. */
  readonly securityCounters: SecurityCounters;
  readonly audit: AuditLog;
  readonly outbox: Outbox & BulkOutbox;
  /** AES-256-GCM with AUTH_ENCRYPTION_KEY (TOTP secrets, tokens in the outbox). */
  readonly secretBox: SecretBox;
  readonly hasher: PasswordHasher;
  /** HMAC-SHA-256 with AUTH_SECRET (customer OTP codes). */
  readonly hmac: Hmac;
  /** Bot check for public forms (Turnstile; disabled until configured). */
  readonly human: HumanVerifier;
  /** Purges cached public pages after catalogue writes (Next.js revalidation). */
  readonly cache: CacheInvalidator;
  /** Read-through cache for the dashboard (Next.js data cache, 60 s). */
  readonly resultCache: ResultCache;
  /** Public URLs for catalogue images. */
  readonly assets: PublicAssetUrls;
  /** First segment of every storage key: the environment, so environments can share a bucket safely. */
  readonly storagePrefix: string;
  /** The site's public origin without a trailing slash (links in messages, e.g. proof links). */
  readonly appUrl: string;
  /** ADMIN_ALERT_EMAIL: where owner alerts go. Null when not configured (development). */
  readonly alertEmail: string | null;
}

/** Module services. Add each module's factory output here as modules are built. */
export interface Services {
  readonly health: HealthService;
  readonly auth: AuthServices;
  readonly customers: CustomersServices;
  readonly dashboard: DashboardServices;
  readonly audit: AuditServices;
  readonly orders: OrdersServices;
  readonly catalog: CatalogServices;
  readonly settings: SettingsServices;
  readonly pricing: PricingServices;
  readonly uploads: UploadsServices;
  readonly checkout: CheckoutServices;
  readonly payments: PaymentsServices;
  readonly proofs: ProofsServices;
  readonly notifications: NotificationsServices;
  readonly marketing: MarketingServices;
  readonly reviews: ReviewsServices;
  readonly jobs: JobsServices;
  readonly seo: SeoServices;
  readonly security: SecurityServices;
}
