import { describe, expect, it, vi } from "vitest";
import { DevConsoleEmailAdapter } from "@/server/adapters/email/dev-console";
import { ResendEmailAdapter } from "@/server/adapters/email/resend";
import { CloudflareImagesProcessor } from "@/server/adapters/image/cloudflare-images";
import { JsquashImageProcessor } from "@/server/adapters/image/jsquash";
import { FakePayHereClient } from "@/server/adapters/payhere/fake";
import { HttpPayHereClient } from "@/server/adapters/payhere/http";
import { MemoryStorageAdapter } from "@/server/adapters/storage/memory";
import { R2StorageAdapter } from "@/server/adapters/storage/r2";
import { parseEnv } from "@/server/config/env";
import { createContainer, createFallbackLogger, createRequestContainer, payhereConfig } from "@/server/container";
import { ANONYMOUS } from "@/server/domain/request-context";
import { InternalError } from "@/server/lib/errors";

const rc = { actor: ANONYMOUS, requestId: "req-1" };

const DEPLOYED = {
  APP_ENV: "production",
  APP_URL: "https://secretlife.lk",
  DATABASE_URL: "postgres://user:pw@ep-example.ap-southeast-1.aws.neon.tech/db",
  STORAGE_DRIVER: "r2",
  R2_ACCOUNT_ID: "acc",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  EMAIL_DRIVER: "resend",
  RESEND_API_KEY: "re_x",
  EMAIL_FROM: "Secret Life <o@secretlife.lk>",
  PAYHERE_DRIVER: "http",
  PAYHERE_MODE: "live",
  PAYHERE_MERCHANT_ID: "1",
  PAYHERE_MERCHANT_SECRET: "s",
  PAYHERE_APP_ID: "a",
  PAYHERE_APP_SECRET: "b",
  CRON_SECRET: "c".repeat(32),
  AUTH_ENCRYPTION_KEY: "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
  AUTH_SECRET: "ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8=",
  ADMIN_ALERT_EMAIL: "owner@secretlife.lk",
  TURNSTILE_SITE_KEY: "0x4AAAAAAAsitekey",
  TURNSTILE_SECRET_KEY: "0x4AAAAAAAsecretkey",
};

describe("createContainer (development)", () => {
  const c = createContainer(parseEnv({}), rc);

  it("builds without a database until one is needed", () => {
    expect(c.rc).toBe(rc);
    expect(() => c.ports.db).toThrow(InternalError);
    expect(() => c.health).toThrow(InternalError);
  });

  it("uses in-memory adapters, fakes and the real image codecs", () => {
    expect(c.ports.storage).toBeInstanceOf(MemoryStorageAdapter);
    expect(c.ports.email).toBeInstanceOf(DevConsoleEmailAdapter);
    expect(c.ports.image).toBeInstanceOf(JsquashImageProcessor);
    expect(c.ports.payhere).toBeInstanceOf(FakePayHereClient);
  });

  it("reuses one instance per port within a request", () => {
    expect(c.ports.storage).toBe(c.ports.storage);
  });

  it("builds the auth services without opening the database or needing the encryption key", async () => {
    // Regression: spreading the lazy ports used to build them all, so a signed-out page failed
    // without DATABASE_URL and AUTH_ENCRYPTION_KEY.
    const fresh = createContainer(parseEnv({}), rc);
    expect(() => fresh.auth).not.toThrow();
    expect(() => fresh.auth.guard.requireAdmin(rc)).toThrow("Please sign in");
    await expect(fresh.auth.sessions.resolve(undefined)).resolves.toMatchObject({ actor: ANONYMOUS, identity: null });
    expect(() => fresh.ports.secretBox).toThrow(InternalError);
  });

  it("builds the customer and orders services without the database, AUTH_SECRET or the encryption key", async () => {
    const fresh = createContainer(parseEnv({}), rc);
    expect(() => fresh.customers).not.toThrow();
    expect(() => fresh.orders).not.toThrow();
    await expect(fresh.customers.sessions.resolve(undefined)).resolves.toMatchObject({ actor: ANONYMOUS, identity: null });
    expect(() => fresh.ports.hmac).toThrow("AUTH_SECRET is not set");
  });
});

describe("createContainer (production)", () => {
  it("uses real adapters, with Cloudflare Images on Workers", () => {
    // Regression: the image port threw in production, so every image upload answered 500.
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    const c = createContainer(parseEnv(DEPLOYED), rc);
    expect(c.ports.storage).toBeInstanceOf(R2StorageAdapter);
    expect(c.ports.email).toBeInstanceOf(ResendEmailAdapter);
    expect(c.ports.image).toBeInstanceOf(CloudflareImagesProcessor);
    vi.unstubAllGlobals();
    expect(c.ports.payhere).toBeInstanceOf(HttpPayHereClient);
  });

  it("builds the live PayHere checkout settings, and none without merchant credentials", () => {
    expect(payhereConfig(parseEnv(DEPLOYED))).toEqual({
      merchantId: "1",
      merchantSecret: "s",
      checkoutUrl: "https://www.payhere.lk/pay/checkout",
      appUrl: "https://secretlife.lk",
    });
    expect(payhereConfig(parseEnv({ ...DEPLOYED, APP_ENV: "development", PAYHERE_DRIVER: "fake", PAYHERE_MERCHANT_SECRET: undefined }))).toBeNull();
  });

  it("opens the database lazily, builds services on demand and closes the pool on dispose", async () => {
    const c = createContainer(parseEnv(DEPLOYED), rc);
    expect(c.ports.db).toBe(c.ports.db);
    expect(c.ports.tx).toBeDefined();
    expect(c.ports.rateLimiter).toBeDefined();
    expect(c.health).toBe(c.health);
    await expect(c.dispose()).resolves.toBeUndefined();
  });
});

describe("createRequestContainer", () => {
  it("builds an anonymous request context with a fresh id and the client IP", () => {
    const request = new Request("https://secretlife.lk/api/health", { headers: { "cf-connecting-ip": "203.0.113.9" } });
    const a = createRequestContainer(request);
    const b = createRequestContainer(request);
    expect(a.rc).toMatchObject({ actor: ANONYMOUS, ip: "203.0.113.9" });
    expect(a.rc.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.rc.requestId).not.toBe(b.rc.requestId);
  });

  it("keeps the user agent for the audit log, capped at 512 characters", () => {
    const ua = (value: string) => new Request("https://secretlife.lk/", { headers: { "user-agent": value } });
    expect(createRequestContainer(ua("Mozilla/5.0")).rc.userAgent).toBe("Mozilla/5.0");
    expect(createRequestContainer(ua("x".repeat(600))).rc.userAgent).toHaveLength(512);
    expect(createRequestContainer(new Request("https://secretlife.lk/")).rc.userAgent).toBeUndefined();
  });
});

describe("createFallbackLogger", () => {
  it("writes redacted JSON lines", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    createFallbackLogger().error("config.invalid", { email: "a@b.lk" });
    expect(String(spy.mock.calls[0]?.[0])).toContain('"email":"[redacted]"');
  });
});
