import { PassThroughResultCache, RecordingCacheInvalidator } from "@/server/adapters/cache/types";
import { FakeClock } from "@/server/adapters/clock";
import { MemoryEmailAdapter } from "@/server/adapters/email/memory";
import { FakeEdgeLimiter } from "@/server/adapters/edge-limit/fake";
import { DisabledHumanVerifier, type HumanVerifier } from "@/server/adapters/human-check/types";
import { SecurityCounterBuffer } from "@/server/adapters/security-counters/buffer";
import { FakeImageProcessor } from "@/server/adapters/image/fake";
import { FakePayHereClient } from "@/server/adapters/payhere/fake";
import { SeededRandom } from "@/server/adapters/random";
import { PostgresRateLimiter } from "@/server/adapters/rate-limit/postgres";
import { MemoryStorageAdapter } from "@/server/adapters/storage/memory";
import { parseEnv } from "@/server/config/env";
import { assembleContainer, wireServices, type Container, type Ports, type Services } from "@/server/container";
import type { Db } from "@/server/db/client";
import { DrizzleTransactionManager } from "@/server/db/transaction";
import { ANONYMOUS, type Actor, type RequestContext } from "@/server/domain/request-context";
import { DrizzleAuditLog } from "@/server/lib/audit/infra/drizzle-audit-log.repository";
import { enforceRateLimit } from "@/server/adapters/rate-limit/types";
import { HmacSha256 } from "@/server/lib/hmac";
import { MemoryLogger } from "@/server/lib/logger";
import { DrizzleOutbox } from "@/server/lib/outbox/infra/drizzle-outbox.repository";
import { StaticPublicAssetUrls } from "@/server/lib/public-asset-url";
import { AesGcmSecretBox } from "@/server/lib/secret-box";
import { createPasswordHasher } from "@/server/modules/identity-shared";

/** Fixed AES-256 key for tests (32 bytes 0x00..0x1f). Never used outside tests. */
export const TEST_AUTH_ENCRYPTION_KEY = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
/** Fixed PayHere merchant settings for tests. Not a real merchant; never used outside tests. */
export const TEST_PAYHERE_CONFIG = {
  merchantId: "1211149",
  merchantSecret: "test-merchant-secret-not-real-0000",
  checkoutUrl: "https://sandbox.payhere.lk/pay/checkout",
  appUrl: "https://shop.secretlife.test",
} as const;

/** Fixed HMAC key for customer OTPs in tests (32 bytes 0x20..0x3f). Never used outside tests. */
export const TEST_AUTH_SECRET = "ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8=";

export interface TestPortOptions {
  readonly seed?: number;
  readonly now?: string;
  /** Bot check; disabled (like production until Turnstile is configured) by default. */
  readonly human?: HumanVerifier;
  /** Edge limiter; allows everything by default (tests of the guard pass their own). */
  readonly edgeLimiter?: FakeEdgeLimiter;
  /** PayHere merchant settings; the test merchant by default, null for "not configured". */
  readonly payhereConfig?: Ports["payhereConfig"];
  /** PAYHERE_MODE=disabled when false. Default true. */
  readonly cardPaymentsEnabled?: boolean;
}

/** Ports with their concrete fake types, so tests can inspect them (`email.sent`, `clock.advance`). */
export interface TestPorts extends Ports {
  readonly clock: FakeClock;
  readonly random: SeededRandom;
  readonly log: MemoryLogger;
  readonly storage: MemoryStorageAdapter;
  readonly image: FakeImageProcessor;
  readonly email: MemoryEmailAdapter;
  readonly payhere: FakePayHereClient;
  readonly cache: RecordingCacheInvalidator;
  readonly resultCache: PassThroughResultCache;
  readonly edgeLimiter: FakeEdgeLimiter;
  readonly securityCounters: SecurityCounterBuffer;
}

export type TestContainer = Container & { readonly ports: TestPorts };

export function createTestPorts(db: Db, options: TestPortOptions = {}): TestPorts {
  const clock = new FakeClock(options.now);
  const random = new SeededRandom(options.seed);
  return {
    db,
    tx: new DrizzleTransactionManager(db),
    clock,
    random,
    log: new MemoryLogger(),
    storage: new MemoryStorageAdapter(clock),
    image: new FakeImageProcessor(),
    email: new MemoryEmailAdapter(),
    payhere: new FakePayHereClient(),
    payhereConfig: options.payhereConfig === undefined ? TEST_PAYHERE_CONFIG : options.payhereConfig,
    cardPaymentsEnabled: options.cardPaymentsEnabled ?? true,
    rateLimiter: new PostgresRateLimiter(db, clock),
    edgeLimiter: options.edgeLimiter ?? new FakeEdgeLimiter().allowAll(),
    securityCounters: new SecurityCounterBuffer(),
    audit: new DrizzleAuditLog(clock, random),
    outbox: new DrizzleOutbox(clock, random),
    secretBox: new AesGcmSecretBox(TEST_AUTH_ENCRYPTION_KEY, random),
    hasher: createPasswordHasher(random),
    hmac: new HmacSha256(TEST_AUTH_SECRET),
    human: options.human ?? new DisabledHumanVerifier(),
    cache: new RecordingCacheInvalidator(),
    resultCache: new PassThroughResultCache(),
    assets: new StaticPublicAssetUrls("https://images.secretlife.test"),
    storagePrefix: "test",
    appUrl: "https://secretlife.test",
    alertEmail: "alerts@secretlife.test",
  };
}

export function testRequestContext(actor: Actor = ANONYMOUS, overrides: Partial<RequestContext> = {}): RequestContext {
  return { actor, requestId: "req-test-0001", ip: "203.0.113.10", userAgent: "Vitest", ...overrides };
}

/** Same wiring as production (`wireServices`), with fakes and a PGlite database. */
export function createTestContainer(db: Db, options: { readonly actor?: Actor } & TestPortOptions = {}): TestContainer {
  const ports = createTestPorts(db, options);
  const services: Services = wireServices(ports);
  return assembleContainer(services, {
    env: parseEnv({ APP_ENV: "test", AUTH_ENCRYPTION_KEY: TEST_AUTH_ENCRYPTION_KEY, AUTH_SECRET: TEST_AUTH_SECRET }),
    rc: testRequestContext(options.actor),
    ports,
    enforceRateLimit: (key, rule) => enforceRateLimit(ports.rateLimiter, key, rule),
    dispose: async () => {},
  }) as TestContainer;
}
