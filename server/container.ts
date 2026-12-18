import "server-only";
import { NextCacheInvalidator, NextResultCache } from "@/server/adapters/cache/next";
import { SystemClock, type Clock } from "@/server/adapters/clock";
import { withDevConsole } from "@/server/adapters/email/dev-console";
import { MemoryEmailAdapter } from "@/server/adapters/email/memory";
import { ResendEmailAdapter } from "@/server/adapters/email/resend";
import type { EmailAdapter } from "@/server/adapters/email/types";
import { CloudflareEdgeLimiter } from "@/server/adapters/edge-limit/cloudflare";
import { buildSentryOptions, SentryErrorReporter } from "@/server/adapters/error-tracking/sentry";
import { DisabledHumanVerifier, type HumanVerifier } from "@/server/adapters/human-check/types";
import { CloudflareTurnstile } from "@/server/adapters/human-check/turnstile";
import { isolateSecurityCounters } from "@/server/adapters/security-counters/buffer";
import { JsquashImageProcessor } from "@/server/adapters/image/jsquash";
import { nodeJsquashWasm } from "@/server/adapters/image/jsquash-node-loader";
import { FakePayHereClient } from "@/server/adapters/payhere/fake";
import { HttpPayHereClient } from "@/server/adapters/payhere/http";
import { DisabledPayHereClient, type PayHereClient } from "@/server/adapters/payhere/types";
import { CryptoRandom, type Random } from "@/server/adapters/random";
import { PostgresRateLimiter } from "@/server/adapters/rate-limit/postgres";
import { enforceRateLimit, type RateLimitRule } from "@/server/adapters/rate-limit/types";
import { MemoryStorageAdapter } from "@/server/adapters/storage/memory";
import { R2StorageAdapter } from "@/server/adapters/storage/r2";
import type { StorageAdapter } from "@/server/adapters/storage/types";
import { isTurnstileTestKey, loadEnv, loadEnvFromBindings, platformBinding, type Env } from "@/server/config/env";
import { createNeonDb, type DbHandle } from "@/server/db/client";
import { DrizzleTransactionManager } from "@/server/db/transaction";
import { ANONYMOUS, type Actor, type RequestContext } from "@/server/domain/request-context";
import { DrizzleAuditLog } from "@/server/lib/audit/infra/drizzle-audit-log.repository";
import { ReportingLogger } from "@/server/lib/error-reporting";
import { InternalError } from "@/server/lib/errors";
import { HmacSha256, type Hmac } from "@/server/lib/hmac";
import { clientIp, type HasHeaders } from "@/server/lib/http";
import { JsonLogger, type Logger } from "@/server/lib/logger";
import { DrizzleOutbox } from "@/server/lib/outbox/infra/drizzle-outbox.repository";
import { StaticPublicAssetUrls } from "@/server/lib/public-asset-url";
import { AesGcmSecretBox, type SecretBox } from "@/server/lib/secret-box";
import { createPasswordHasher } from "@/server/modules/identity-shared";
import { PAYHERE_CHECKOUT_URL, type PayHereConfig } from "@/server/modules/payments";
import type { Ports, Services } from "./container-types";
import { lazy, wireServices } from "./container-wiring";

export type { Ports, Services } from "./container-types";
export { wireServices } from "./container-wiring";

export interface Container extends Services {
  readonly env: Env;
  readonly rc: RequestContext;
  readonly ports: Ports;
  /** Records a hit and throws RateLimitedError when over the limit. */
  enforceRateLimit(key: string, rule: RateLimitRule): Promise<void>;
  /** Releases per-request resources (the database pool). Call once the response is ready. */
  dispose(): Promise<void>;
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
  if (env.PAYHERE_MODE === "disabled") return new DisabledPayHereClient();
  if (env.PAYHERE_DRIVER === "fake") return new FakePayHereClient();
  if (!env.PAYHERE_APP_ID || !env.PAYHERE_APP_SECRET) throw new InternalError("PayHere API credentials are not set");
  return new HttpPayHereClient({ mode: env.PAYHERE_MODE, appId: env.PAYHERE_APP_ID, appSecret: env.PAYHERE_APP_SECRET }, clock);
}

/** Merchant settings for the checkout form and notify check; null until both are set, or when PayHere is disabled. */
export function payhereConfig(env: Env): PayHereConfig | null {
  if (env.PAYHERE_MODE === "disabled") return null;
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

/** Cloudflare's test secrets answer for this hostname, whatever the site's. */
const TURNSTILE_TEST_HOST = "example.com";

/**
 * Turnstile once both keys are set (env.ts requires them in deployed environments); off otherwise,
 * so local development works without keys. Answers are accepted only for our own hostname.
 */
function createHumanVerifier(env: Env): HumanVerifier {
  if (!env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY) return new DisabledHumanVerifier();
  const host = new URL(env.APP_URL).hostname;
  const allowedHosts = isTurnstileTestKey(env.TURNSTILE_SECRET_KEY) ? [host, TURNSTILE_TEST_HOST] : [host];
  return new CloudflareTurnstile({ secret: env.TURNSTILE_SECRET_KEY, allowedHosts, fetch: (input, init) => fetch(input, init) });
}

/** Bot and flood protection (guide §10): Turnstile, the edge limiter and the isolate's counters. */
function botProtection(env: Env, log: Logger, clock: Clock): Pick<Ports, "human" | "edgeLimiter" | "securityCounters"> {
  return {
    human: createHumanVerifier(env),
    edgeLimiter: new CloudflareEdgeLimiter({ binding: platformBinding, log, now: () => clock.now().getTime() }),
    securityCounters: isolateSecurityCounters,
  };
}

/** The redacting JSON logger; error-level entries also go to Sentry when a DSN is configured. */
function createLogger(level: Env["LOG_LEVEL"], reportErrors: boolean, clock: Clock): Logger {
  const log = new JsonLogger({ level, now: () => clock.now() });
  return reportErrors ? new ReportingLogger(log, new SentryErrorReporter()) : log;
}

function createPorts(env: Env, rc: RequestContext, handles: DbHandle[]): Ports {
  const clock = new SystemClock();
  const random = new CryptoRandom();
  const log = createLogger(env.LOG_LEVEL, env.SENTRY_DSN !== undefined, clock).child({ requestId: rc.requestId });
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
  return {
    get db() { return db(); },
    get tx() { return tx(); },
    get storage() { return storage(); },
    get email() { return email(); },
    get rateLimiter() { return rateLimiter(); },
    get image() { return image(); },
    get payhere() { return payhere(); },
    payhereConfig: payhereConfig(env), cardPaymentsEnabled: env.PAYHERE_MODE !== "disabled",
    get secretBox() { return secretBox(); },
    get hmac() { return hmac(); },
    clock, random, log, audit, outbox, hasher,
    assets: new StaticPublicAssetUrls(env.PUBLIC_ASSETS_URL),
    ...botProtection(env, log, clock),
    cache: new NextCacheInvalidator(), resultCache: new NextResultCache(),
    storagePrefix: env.APP_ENV,
    appUrl: env.APP_URL.replace(/\/+$/, ""),
    alertEmail: env.ADMIN_ALERT_EMAIL ?? null,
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

/**
 * The public Turnstile site key for the forms, or undefined when Turnstile is off (the server then
 * skips the check too). Only the site key: the secret never leaves the server.
 */
export function turnstileSiteKey(): string | undefined {
  const env = loadEnv();
  return env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY ? env.TURNSTILE_SITE_KEY : undefined;
}

/** Container for background work with no request (outbox delivery, scheduled jobs): a system actor. */
export function createSystemContainer(job: string): Container {
  return createContainer(loadEnv(), { actor: { type: "system", job }, requestId: new CryptoRandom().uuid() });
}

/**
 * Container for a Cloudflare cron trigger (`worker/index.ts` → `scheduled()`): config comes from the
 * Worker's bindings, and the actor is the scheduler (each job gets its own system actor).
 */
export function createScheduledContainer(bindings: Readonly<Record<string, unknown>>): Container {
  return createContainer(loadEnvFromBindings(bindings), { actor: { type: "system", job: "scheduler" }, requestId: new CryptoRandom().uuid() });
}

/** Logger for failures that happen before a container exists (e.g. invalid configuration). */
export function createFallbackLogger(): Logger {
  // Reports too: a broken configuration is exactly what should page someone. Without a Sentry
  // client (no DSN) the reporter is a no-op.
  return createLogger("info", true, new SystemClock());
}

function bindingString(bindings: Readonly<Record<string, unknown>>, name: string): string | undefined {
  const value = bindings[name];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

/**
 * Sentry options for `withSentry` in worker/index.ts, read from the Worker's bindings (SENTRY_DSN
 * secret, SENTRY_RELEASE var set to the git SHA at deploy, APP_ENV). Undefined disables Sentry.
 */
export function sentryOptions(bindings: Readonly<Record<string, unknown>>): ReturnType<typeof buildSentryOptions> {
  return buildSentryOptions({
    dsn: bindingString(bindings, "SENTRY_DSN"),
    release: bindingString(bindings, "SENTRY_RELEASE"),
    environment: bindingString(bindings, "APP_ENV") ?? "development",
  });
}
