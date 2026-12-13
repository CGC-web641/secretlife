import "server-only";
import { NextCacheInvalidator } from "@/server/adapters/cache/next";
import type { CacheInvalidator } from "@/server/adapters/cache/types";
import { SystemClock, type Clock } from "@/server/adapters/clock";
import { withDevConsole } from "@/server/adapters/email/dev-console";
import { MemoryEmailAdapter } from "@/server/adapters/email/memory";
import { ResendEmailAdapter } from "@/server/adapters/email/resend";
import type { EmailAdapter } from "@/server/adapters/email/types";
import { DisabledHumanVerifier, type HumanVerifier } from "@/server/adapters/human-check/types";
import { JsquashImageProcessor } from "@/server/adapters/image/jsquash";
import { nodeJsquashWasm } from "@/server/adapters/image/jsquash-node-loader";
import type { ImageProcessor } from "@/server/adapters/image/types";
import { FakePayHereClient } from "@/server/adapters/payhere/fake";
import { HttpPayHereClient } from "@/server/adapters/payhere/http";
import type { PayHereClient } from "@/server/adapters/payhere/types";
import { CryptoRandom, type Random } from "@/server/adapters/random";
import { PostgresRateLimiter } from "@/server/adapters/rate-limit/postgres";
import { enforceRateLimit, type RateLimiter, type RateLimitRule } from "@/server/adapters/rate-limit/types";
import { MemoryStorageAdapter } from "@/server/adapters/storage/memory";
import { R2StorageAdapter } from "@/server/adapters/storage/r2";
import type { StorageAdapter } from "@/server/adapters/storage/types";
import { loadEnv, type Env } from "@/server/config/env";
import { createNeonDb, type Db, type DbHandle } from "@/server/db/client";
import { DrizzleTransactionManager, type TransactionManager } from "@/server/db/transaction";
import { ANONYMOUS, type Actor, type RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { DrizzleAuditLog } from "@/server/lib/audit/infra/drizzle-audit-log.repository";
import { InternalError } from "@/server/lib/errors";
import { HmacSha256, type Hmac } from "@/server/lib/hmac";
import { extendDeps } from "@/server/lib/lazy-deps";
import { clientIp, type HasHeaders } from "@/server/lib/http";
import { JsonLogger, type Logger } from "@/server/lib/logger";
import { DrizzleOutbox } from "@/server/lib/outbox/infra/drizzle-outbox.repository";
import type { Outbox } from "@/server/lib/outbox/outbox";
import { StaticPublicAssetUrls, type PublicAssetUrls } from "@/server/lib/public-asset-url";
import { AesGcmSecretBox, type SecretBox } from "@/server/lib/secret-box";
import { createAuthModule, type AuthServices } from "@/server/modules/auth";
import { createCatalogModule, type CatalogServices } from "@/server/modules/catalog";
import { createCheckoutModule, PendingCardPaymentStarter, type CheckoutServices } from "@/server/modules/checkout";
import { createCustomersModule, type CustomersServices } from "@/server/modules/customers";
import { createHealthModule, type HealthService } from "@/server/modules/health";
import { createPasswordHasher, type PasswordHasher } from "@/server/modules/identity-shared";
import { createOrdersModule, type OrdersServices } from "@/server/modules/orders";
import { createPaymentsModule, PAYHERE_CHECKOUT_URL, type PaymentsServices, type PayHereConfig } from "@/server/modules/payments";
import { createProofsModule, type ProofsServices } from "@/server/modules/proofs";
import { createPricingModule, type PricingServices } from "@/server/modules/pricing";
import { createSettingsModule, type SettingsServices } from "@/server/modules/settings";
import { createUploadsModule, type UploadsServices } from "@/server/modules/uploads";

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
  readonly rateLimiter: RateLimiter;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  /** AES-256-GCM with AUTH_ENCRYPTION_KEY (TOTP secrets, tokens in the outbox). */
  readonly secretBox: SecretBox;
  readonly hasher: PasswordHasher;
  /** HMAC-SHA-256 with AUTH_SECRET (customer OTP codes). */
  readonly hmac: Hmac;
  /** Bot check for public forms (Turnstile; disabled until configured). */
  readonly human: HumanVerifier;
  /** Purges cached public pages after catalogue writes (Next.js revalidation). */
  readonly cache: CacheInvalidator;
  /** Public URLs for catalogue images. */
  readonly assets: PublicAssetUrls;
  /** First segment of every storage key: the environment, so environments can share a bucket safely. */
  readonly storagePrefix: string;
  /** The site's public origin without a trailing slash (links in messages, e.g. proof links). */
  readonly appUrl: string;
}

/** Module services. Add each module's factory output here as modules are built. */
export interface Services {
  readonly health: HealthService;
  readonly auth: AuthServices;
  readonly customers: CustomersServices;
  readonly orders: OrdersServices;
  readonly catalog: CatalogServices;
  readonly settings: SettingsServices;
  readonly pricing: PricingServices;
  readonly uploads: UploadsServices;
  readonly checkout: CheckoutServices;
  readonly payments: PaymentsServices;
  readonly proofs: ProofsServices;
}

export interface Container extends Services {
  readonly env: Env;
  readonly rc: RequestContext;
  readonly ports: Ports;
  /** Records a hit and throws RateLimitedError when over the limit. */
  enforceRateLimit(key: string, rule: RateLimitRule): Promise<void>;
  /** Releases per-request resources (the database pool). Call once the response is ready. */
  dispose(): Promise<void>;
}

/** Builds a value on first use, then reuses it for the rest of the request. */
function lazy<T>(factory: () => T): () => T {
  let box: { readonly value: T } | undefined;
  return () => (box ??= { value: factory() }).value;
}

/** Checkout needs a port from six modules; each getter resolves its module on first use. */
function wireCheckout(
  ports: Ports,
  m: {
    readonly customers: () => CustomersServices; readonly orders: () => OrdersServices; readonly catalog: () => CatalogServices;
    readonly settings: () => SettingsServices; readonly pricing: () => PricingServices; readonly uploads: () => UploadsServices;
    readonly payments: () => PaymentsServices;
  },
): CheckoutServices {
  return createCheckoutModule(extendDeps(ports, {
    get guard() { return m.customers().guard; },
    get customers() { return m.customers().account; },
    get addressBook() { return m.customers().addresses; },
    get orders() { return m.orders().forCheckout; },
    get catalog() { return m.catalog().forCheckout; },
    get settings() { return m.settings().forCheckout; },
    get quotes() { return m.pricing().quotes; },
    get photos() { return m.uploads().lifecycle; },
    // Without merchant settings (local development) card orders wait on the account page.
    get cardPayments() { return ports.payhereConfig ? m.payments().card : new PendingCardPaymentStarter(); },
  }));
}

/** Payments needs the order store, the slip lookup and both realms' guards. */
function wireOrders(ports: Ports, m: { readonly auth: () => AuthServices; readonly uploads: () => UploadsServices; readonly settings: () => SettingsServices; readonly proofs: () => ProofsServices }): OrdersServices {
  return createOrdersModule(extendDeps(ports, {
    get guard() { return m.auth().guard; },
    get media() { return m.uploads().access; },
    get retention() { return m.uploads().lifecycle; },
    get settings() { return m.settings().forOrders; },
    get proofs() { return m.proofs().forOrders; },
    get files() { return m.uploads().proofMedia; },
  }));
}

function wireProofs(ports: Ports, m: { readonly auth: () => AuthServices; readonly orders: () => OrdersServices; readonly uploads: () => UploadsServices; readonly settings: () => SettingsServices }): ProofsServices {
  return createProofsModule(extendDeps(ports, {
    get guard() { return m.auth().guard; },
    get orders() { return m.orders().forProofs; },
    get files() { return m.uploads().proofMedia; },
    get settings() { return m.settings().forProofs; },
  }));
}

function wirePayments(
  ports: Ports,
  m: { readonly auth: () => AuthServices; readonly customers: () => CustomersServices; readonly orders: () => OrdersServices; readonly uploads: () => UploadsServices },
): PaymentsServices {
  return createPaymentsModule(extendDeps(ports, {
    get config() {
      if (!ports.payhereConfig) throw new InternalError("PayHere merchant settings are not set");
      return ports.payhereConfig;
    },
    get orders() { return m.orders().forPayments; },
    get slips() { return m.uploads().forPayments; },
    get staff() { return m.auth().guard; },
    get customers() { return m.customers().guard; },
  }));
}

/**
 * Wires module services from ports, each built on first use so a request only constructs
 * (and connects) what it touches. Shared by production and test containers.
 */
export function wireServices(ports: Ports): Services {
  const health = lazy(() => createHealthModule(ports).health);
  const auth = lazy(() => createAuthModule(ports));
  const orders: () => OrdersServices = lazy(() => wireOrders(ports, { auth, uploads, settings, proofs }));
  const proofs: () => ProofsServices = lazy(() => wireProofs(ports, { auth, orders, uploads, settings }));
  const customers = lazy(() => createCustomersModule(extendDeps(ports, { get orders() { return orders().forCustomers; } })));
  // Catalog and settings each need a small port from the other; the getters resolve on first use.
  const catalog: () => CatalogServices = lazy(() =>
    createCatalogModule(extendDeps(ports, { get guard() { return auth().guard; }, get storeOptions() { return settings().options; }, get images() { return uploads().forCatalog; } })),
  );
  const settings: () => SettingsServices = lazy(() =>
    createSettingsModule(extendDeps(ports, { get guard() { return auth().guard; }, get optionUsage() { return catalog().optionUsage; } })),
  );
  const pricing = lazy(() =>
    createPricingModule(extendDeps(ports, { get catalog() { return catalog().prices; }, get settings() { return settings().options; } })),
  );
  const uploads: () => UploadsServices = lazy(() =>
    createUploadsModule(extendDeps(ports, {
      get guard() { return auth().guard; },
      get orders() { return orders().forUploads; },
      get limits() { return settings().uploads; },
    })),
  );
  const payments: () => PaymentsServices = lazy(() => wirePayments(ports, { auth, customers, orders, uploads }));
  const checkout = lazy(() => wireCheckout(ports, { customers, orders, catalog, settings, pricing, uploads, payments }));
  return {
    get health() { return health(); },
    get auth() { return auth(); },
    get customers() { return customers(); },
    get orders() { return orders(); },
    get catalog() { return catalog(); },
    get settings() { return settings(); },
    get pricing() { return pricing(); },
    get uploads() { return uploads(); },
    get checkout() { return checkout(); },
    get payments() { return payments(); },
    get proofs() { return proofs(); },
  };
}

/**
 * Builds a container object without invoking the services' lazy getters
 * (object spread would call every getter and build every module).
 */
export function assembleContainer(services: Services, rest: Omit<Container, keyof Services>): Container {
  return Object.defineProperties({ ...rest }, Object.getOwnPropertyDescriptors(services)) as Container;
}

function notBuiltYet(port: string, module: string): never {
  throw new InternalError(`${port} for deployed environments is implemented in the ${module} module`);
}

function createStorage(env: Env, clock: Clock): StorageAdapter {
  if (env.STORAGE_DRIVER === "memory") return new MemoryStorageAdapter(clock);
  const { R2_ACCOUNT_ID: accountId, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey } = env;
  if (!accountId || !accessKeyId || !secretAccessKey) throw new InternalError("R2 credentials are not set");
  const buckets = { private: env.R2_PRIVATE_BUCKET, public: env.R2_PUBLIC_BUCKET };
  return new R2StorageAdapter({ accountId, accessKeyId, secretAccessKey, buckets }, clock);
}

/**
 * The email port. In local development (APP_ENV=development) with the memory driver, each email
 * is also printed to the server console so you can read sign-in codes; never anywhere else.
 */
export function createEmail(env: Env, print: (line: string) => void = (line) => console.info(line)): EmailAdapter {
  if (env.EMAIL_DRIVER === "memory") return withDevConsole(env.APP_ENV, new MemoryEmailAdapter(), print);
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) throw new InternalError("Resend settings are not set");
  return new ResendEmailAdapter({ apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM });
}

function createPayHere(env: Env, clock: Clock): PayHereClient {
  if (env.PAYHERE_DRIVER === "fake") return new FakePayHereClient();
  if (!env.PAYHERE_APP_ID || !env.PAYHERE_APP_SECRET) throw new InternalError("PayHere API credentials are not set");
  return new HttpPayHereClient({ mode: env.PAYHERE_MODE, appId: env.PAYHERE_APP_ID, appSecret: env.PAYHERE_APP_SECRET }, clock);
}

/** Merchant settings for the checkout form and notify check; null until both are set. */
export function payhereConfig(env: Env): PayHereConfig | null {
  if (!env.PAYHERE_MERCHANT_ID || !env.PAYHERE_MERCHANT_SECRET) return null;
  return {
    merchantId: env.PAYHERE_MERCHANT_ID,
    merchantSecret: env.PAYHERE_MERCHANT_SECRET,
    checkoutUrl: PAYHERE_CHECKOUT_URL[env.PAYHERE_MODE],
    appUrl: env.APP_URL.replace(/\/+$/, ""),
  };
}

function isDeployed(env: Env): boolean {
  return env.APP_ENV === "staging" || env.APP_ENV === "production";
}

/** Ports that need a secret key: built on first use, so a request that never uses them needs no key. */
function keyedPorts(env: Env, random: Random): { readonly secretBox: () => SecretBox; readonly hmac: () => Hmac } {
  return {
    secretBox: lazy(() => {
      if (!env.AUTH_ENCRYPTION_KEY) throw new InternalError("AUTH_ENCRYPTION_KEY is not set");
      return new AesGcmSecretBox(env.AUTH_ENCRYPTION_KEY, random);
    }),
    hmac: lazy(() => {
      if (!env.AUTH_SECRET) throw new InternalError("AUTH_SECRET is not set");
      return new HmacSha256(env.AUTH_SECRET);
    }),
  };
}

function createPorts(env: Env, rc: RequestContext, handles: DbHandle[]): Ports {
  const clock = new SystemClock();
  const random = new CryptoRandom();
  const log = new JsonLogger({ level: env.LOG_LEVEL, now: () => clock.now() }).child({ requestId: rc.requestId });
  const db = lazy(() => {
    if (!env.DATABASE_URL) throw new InternalError("DATABASE_URL is not set");
    const handle = createNeonDb(env.DATABASE_URL);
    handles.push(handle);
    return handle.db;
  });
  const tx = lazy(() => new DrizzleTransactionManager(db()));
  const storage = lazy(() => createStorage(env, clock));
  const email = lazy(() => createEmail(env));
  const rateLimiter = lazy(() => new PostgresRateLimiter(db(), clock));
  // TODO(deploy): Workers can't read node_modules; they need a loader that imports the .wasm files (ADR 0012).
  const image = lazy(() => (isDeployed(env) ? notBuiltYet("ImageProcessor (Workers WASM loader)", "deployment") : new JsquashImageProcessor(nodeJsquashWasm(process.cwd()))));
  const payhere = lazy(() => createPayHere(env, clock));
  const audit = new DrizzleAuditLog(clock, random);
  const outbox = new DrizzleOutbox(clock, random);
  const { secretBox, hmac } = keyedPorts(env, random);
  const hasher = createPasswordHasher(random);
  const human = new DisabledHumanVerifier();
  const cache = new NextCacheInvalidator();
  const assets = new StaticPublicAssetUrls(env.PUBLIC_ASSETS_URL);
  return {
    get db() { return db(); },
    get tx() { return tx(); },
    get storage() { return storage(); },
    get email() { return email(); },
    get rateLimiter() { return rateLimiter(); },
    get image() { return image(); },
    get payhere() { return payhere(); },
    payhereConfig: payhereConfig(env),
    get secretBox() { return secretBox(); },
    get hmac() { return hmac(); },
    clock, random, log, audit, outbox, hasher, human, cache, assets,
    storagePrefix: env.APP_ENV,
    appUrl: env.APP_URL.replace(/\/+$/, ""),
  };
}

/**
 * Composition root: the only place (besides tests) that constructs concrete adapters and
 * repositories. Built per request because database pools can't be shared across requests
 * on Workers. Ports are created lazily, so a request only opens what it uses.
 */
export function createContainer(env: Env, rc: RequestContext): Container {
  const handles: DbHandle[] = [];
  const ports = createPorts(env, rc, handles);
  return assembleContainer(wireServices(ports), {
    env,
    rc,
    ports,
    enforceRateLimit: (key, rule) => enforceRateLimit(ports.rateLimiter, key, rule),
    dispose: async () => {
      await Promise.allSettled(handles.splice(0).map((handle) => handle.close()));
    },
  });
}

/** Longer user agents are cut, so a client can't bloat audit rows. */
const MAX_USER_AGENT_LENGTH = 512;

/**
 * Container for a route handler, server action or server component: loads config and builds the
 * RequestContext from the request headers (server actions and components only have headers).
 */
export function createRequestContainer(request: HasHeaders, actor: Actor = ANONYMOUS): Container {
  const env = loadEnv();
  const userAgent = request.headers.get("user-agent")?.slice(0, MAX_USER_AGENT_LENGTH);
  return createContainer(env, { actor, requestId: new CryptoRandom().uuid(), ip: clientIp(request), userAgent });
}

/**
 * Container for work that has no request: cached public catalogue reads (`unstable_cache` may not
 * read headers or cookies) and build-time prerendering. Always anonymous.
 */
export function createPublicContainer(): Container {
  return createContainer(loadEnv(), { actor: ANONYMOUS, requestId: new CryptoRandom().uuid() });
}

/** Logger for failures that happen before a container exists (e.g. invalid configuration). */
export function createFallbackLogger(): Logger {
  const clock = new SystemClock();
  return new JsonLogger({ level: "info", now: () => clock.now() });
}
