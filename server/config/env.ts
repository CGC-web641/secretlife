import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";
import { InternalError } from "@/server/lib/errors";

const optionalString = z
  .string()
  .trim()
  .transform((value) => (value === "" ? undefined : value))
  .optional();

const EnvShape = z.object({
  APP_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  APP_URL: z.url().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  DATABASE_URL: optionalString,
  STORAGE_DRIVER: z.enum(["r2", "memory"]).default("memory"),
  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_PRIVATE_BUCKET: z.string().min(1).default("secretlife-private"),
  R2_PUBLIC_BUCKET: z.string().min(1).default("secretlife-public"),
  EMAIL_DRIVER: z.enum(["resend", "memory"]).default("memory"),
  RESEND_API_KEY: optionalString,
  EMAIL_FROM: optionalString,
  PAYHERE_DRIVER: z.enum(["http", "fake"]).default("fake"),
  /**
   * `disabled` turns card payments off (no PayHere account yet): the card option is hidden,
   * createOrder rejects "card", and the PayHere secrets may be unset (payment guide §3.1).
   */
  PAYHERE_MODE: z.enum(["disabled", "sandbox", "live"]).default("sandbox"),
  PAYHERE_MERCHANT_ID: optionalString,
  PAYHERE_MERCHANT_SECRET: optionalString,
  PAYHERE_APP_ID: optionalString,
  PAYHERE_APP_SECRET: optionalString,
  CRON_SECRET: optionalString.pipe(z.string().min(32).optional()),
  /** The VPS fallback `POST /api/cron/[job]` (prompt 12). Off unless exactly "true"; Workers use cron triggers. */
  CRON_HTTP_ENABLED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  /** AES-256-GCM key for staff TOTP secrets: base64 of exactly 32 bytes (43 characters + "="). */
  AUTH_ENCRYPTION_KEY: optionalString.pipe(
    z.string().regex(/^[A-Za-z0-9+/]{43}=$/, "must be base64 of 32 bytes").optional(),
  ),
  /** HMAC key for customer email OTPs (prompt 03B): base64 of at least 32 random bytes. */
  AUTH_SECRET: optionalString.pipe(
    z.string().regex(/^[A-Za-z0-9+/]{43,}={0,2}$/, "must be base64 of at least 32 bytes").optional(),
  ),
  /** Where security alerts go (breach handling, PDPA). Staff address, not a secret. */
  ADMIN_ALERT_EMAIL: optionalString.pipe(z.email().optional()),
  SENTRY_DSN: optionalString.pipe(z.url().optional()),
  /** The deployed git SHA, set by the deploy job (`--var SENTRY_RELEASE:<sha>`); tags Sentry events. */
  SENTRY_RELEASE: optionalString,
  /** Cloudflare Turnstile (prompt 17). The secret is server-only; the site key is public but read here too (SEC-2.6: no NEXT_PUBLIC_). */
  TURNSTILE_SECRET_KEY: optionalString,
  TURNSTILE_SITE_KEY: optionalString,
  /** Public bucket's base URL for catalogue images (prompt 04), e.g. https://images.secretlife.lk. */
  PUBLIC_ASSETS_URL: optionalString.pipe(z.url().startsWith("https://", "must use https").optional()),
});

type RawEnv = z.output<typeof EnvShape>;

/**
 * Cloudflare's documented Turnstile test keys (site `1x00000000000000000000AA`, secret
 * `1x0000000000000000000000000000000AA`, and their 2x/3x variants): a digit, "x", then zeros.
 */
export function isTurnstileTestKey(key: string | undefined): boolean {
  return key !== undefined && /^[123]x0{20,}[A-Z]{2}$/u.test(key);
}

/** PayHere outside development: the real driver when it's on; production is live or disabled, never the sandbox (payment guide §3.1). */
function payhereRequirements(env: RawEnv): string[] {
  const problems: string[] = [];
  if (env.PAYHERE_MODE !== "disabled" && env.PAYHERE_DRIVER !== "http") problems.push("PAYHERE_DRIVER must be http");
  if (env.APP_ENV === "production" && env.PAYHERE_MODE === "sandbox") problems.push("PAYHERE_MODE must be live or disabled");
  return problems;
}

/** Keys that must be set (and drivers that must be real) outside development and tests. */
function deployedRequirements(env: RawEnv): string[] {
  const problems: string[] = [];
  const need = (key: keyof RawEnv): void => {
    if (env[key] === undefined) problems.push(`${key} is required`);
  };
  need("DATABASE_URL");
  need("CRON_SECRET");
  need("AUTH_ENCRYPTION_KEY");
  need("AUTH_SECRET");
  need("ADMIN_ALERT_EMAIL");
  if (env.STORAGE_DRIVER !== "r2") problems.push("STORAGE_DRIVER must be r2");
  if (env.EMAIL_DRIVER !== "resend") problems.push("EMAIL_DRIVER must be resend");
  problems.push(...payhereRequirements(env));
  if (!env.APP_URL.startsWith("https://")) problems.push("APP_URL must use https");
  need("TURNSTILE_SECRET_KEY");
  need("TURNSTILE_SITE_KEY");
  if (env.APP_ENV === "production" && (isTurnstileTestKey(env.TURNSTILE_SECRET_KEY) || isTurnstileTestKey(env.TURNSTILE_SITE_KEY))) {
    problems.push("TURNSTILE keys must not be Cloudflare's test keys in production");
  }
  return problems;
}

/** Keys a selected driver needs, in every environment. */
function driverRequirements(env: RawEnv): string[] {
  const required: (keyof RawEnv)[] = [];
  if (env.STORAGE_DRIVER === "r2") required.push("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY");
  if (env.EMAIL_DRIVER === "resend") required.push("RESEND_API_KEY", "EMAIL_FROM");
  if (env.PAYHERE_DRIVER === "http" && env.PAYHERE_MODE !== "disabled") {
    required.push("PAYHERE_MERCHANT_ID", "PAYHERE_MERCHANT_SECRET", "PAYHERE_APP_ID", "PAYHERE_APP_SECRET");
  }
  return required.filter((key) => env[key] === undefined).map((key) => `${key} is required`);
}

export const EnvSchema = EnvShape.superRefine((env, ctx) => {
  if ((env.TURNSTILE_SECRET_KEY === undefined) !== (env.TURNSTILE_SITE_KEY === undefined)) {
    ctx.addIssue({ code: "custom", message: "TURNSTILE_SECRET_KEY and TURNSTILE_SITE_KEY must be set together" });
  }
  const deployed = env.APP_ENV === "staging" || env.APP_ENV === "production";
  const problems = [...driverRequirements(env), ...(deployed ? deployedRequirements(env) : [])];
  for (const message of problems) ctx.addIssue({ code: "custom", message });
});

export type Env = z.output<typeof EnvSchema>;

/**
 * Validates configuration. The error names the keys that are wrong but never their values,
 * so it is safe to log.
 */
export function parseEnv(source: Readonly<Record<string, unknown>>): Env {
  const result = EnvSchema.safeParse(source);
  if (result.success) return result.data;
  const details = result.error.issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
    .join("; ");
  throw new InternalError(`Invalid configuration: ${details}`);
}

/**
 * Loads config for the current request: Cloudflare vars and secrets (also available in
 * `next dev` through the OpenNext dev proxy) layered over `process.env`.
 * This file and server/container.ts are the only places that read the platform environment.
 */
export function loadEnv(): Env {
  return parseEnv(platformSource());
}

/** Cloudflare vars and secrets layered over `process.env`. */
function platformSource(): Record<string, unknown> {
  let cloudflareEnv: Record<string, unknown> = {};
  try {
    cloudflareEnv = { ...getCloudflareContext().env };
  } catch {
    // Not running inside the Cloudflare runtime or dev proxy (e.g. a plain Node script).
  }
  return { ...process.env, ...cloudflareEnv };
}

export type AppEnv = Env["APP_ENV"];
const AppEnvOnly = EnvShape.pick({ APP_ENV: true });

/**
 * Only APP_ENV, for robots.txt and the proxy (prompt 14). They run on every crawl or request, so they
 * don't depend on the whole configuration parsing. Anything unreadable counts as "development",
 * the restrictive answer: noindex, and robots.txt disallows everything.
 */
export function loadAppEnv(): AppEnv {
  const parsed = AppEnvOnly.safeParse(platformSource());
  return parsed.success ? parsed.data.APP_ENV : "development";
}

/** What proxy.ts needs on every request: the CSP origins and the database for the CSP mode. */
export interface EdgeConfig {
  readonly appEnv: AppEnv;
  readonly payhereMode: Env["PAYHERE_MODE"];
  readonly r2AccountId: string | null;
  readonly publicAssetsUrl: string | null;
  readonly databaseUrl: string | null;
}

const EdgeShape = EnvShape.pick({ APP_ENV: true, PAYHERE_MODE: true, R2_ACCOUNT_ID: true, PUBLIC_ASSETS_URL: true, DATABASE_URL: true });

/**
 * The proxy's subset of the configuration (prompt 15). It runs on every request, so it never
 * throws: an unreadable value falls back to the restrictive answer (development robots, sandbox
 * PayHere, no extra CSP hosts, no database → CSP stays report-only).
 */
export function loadEdgeConfig(): EdgeConfig {
  const parsed = EdgeShape.safeParse(platformSource());
  if (!parsed.success) return { appEnv: "development", payhereMode: "sandbox", r2AccountId: null, publicAssetsUrl: null, databaseUrl: null };
  const e = parsed.data;
  return { appEnv: e.APP_ENV, payhereMode: e.PAYHERE_MODE, r2AccountId: e.R2_ACCOUNT_ID ?? null, publicAssetsUrl: e.PUBLIC_ASSETS_URL ?? null, databaseUrl: e.DATABASE_URL ?? null };
}

/**
 * One Worker binding by name (the Workers Rate Limiting bindings, prompt 17), read in the current
 * request's Cloudflare context. Undefined outside the Cloudflare runtime and the dev proxy.
 */
export function platformBinding(name: string): unknown {
  try {
    return (getCloudflareContext().env as Record<string, unknown>)[name];
  } catch {
    return undefined;
  }
}

/** True inside workerd (deployed Workers and `npm run preview`); false in Node (`next dev`, tests). */
export function isWorkersRuntime(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

/**
 * Loads config from Worker bindings passed in directly: the `scheduled()` handler runs outside
 * OpenNext's request context, where `getCloudflareContext()` isn't available.
 */
export function loadEnvFromBindings(bindings: Readonly<Record<string, unknown>>): Env {
  return parseEnv({ ...process.env, ...bindings });
}
