import { describe, expect, it } from "vitest";
import { parseEnv } from "@/server/config/env";
import { InternalError } from "@/server/lib/errors";

const PRODUCTION = {
  APP_ENV: "production",
  APP_URL: "https://secretlife.lk",
  DATABASE_URL: "postgres://neon.example/db",
  STORAGE_DRIVER: "r2",
  R2_ACCOUNT_ID: "acc",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret-value-123",
  EMAIL_DRIVER: "resend",
  RESEND_API_KEY: "re_123",
  EMAIL_FROM: "Secret Life <orders@secretlife.lk>",
  PAYHERE_DRIVER: "http",
  PAYHERE_MODE: "live",
  PAYHERE_MERCHANT_ID: "1210000",
  PAYHERE_MERCHANT_SECRET: "merchant-secret",
  PAYHERE_APP_ID: "app",
  PAYHERE_APP_SECRET: "app-secret",
  CRON_SECRET: "c".repeat(32),
  AUTH_ENCRYPTION_KEY: "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
  AUTH_SECRET: "c2VjcmV0LWxpZmUtb3RwLWhtYWMta2V5LWZvci10ZXN0cy0wMQ==",
  ADMIN_ALERT_EMAIL: "owner@secretlife.lk",
  TURNSTILE_SITE_KEY: "0x4AAAAAAAsitekey",
  TURNSTILE_SECRET_KEY: "0x4AAAAAAAsecretkey",
} as const;

function problems(source: Record<string, unknown>): string {
  try {
    parseEnv(source);
    return "";
  } catch (error) {
    expect(error).toBeInstanceOf(InternalError);
    return (error as Error).message;
  }
}

describe("parseEnv", () => {
  it("gives safe local defaults with nothing set", () => {
    const env = parseEnv({});
    expect(env).toMatchObject({ APP_ENV: "development", STORAGE_DRIVER: "memory", EMAIL_DRIVER: "memory", PAYHERE_DRIVER: "fake" });
  });

  it("treats empty strings as unset", () => {
    expect(parseEnv({ DATABASE_URL: "", RESEND_API_KEY: "  " }).DATABASE_URL).toBeUndefined();
  });

  it("accepts a complete production config", () => {
    expect(parseEnv(PRODUCTION).APP_ENV).toBe("production");
  });

  it("refuses production with fake drivers or missing secrets, naming the keys", () => {
    const message = problems({ APP_ENV: "production", APP_URL: "https://secretlife.lk" });
    for (const fragment of ["DATABASE_URL", "CRON_SECRET", "AUTH_ENCRYPTION_KEY", "AUTH_SECRET", "ADMIN_ALERT_EMAIL", "STORAGE_DRIVER", "EMAIL_DRIVER", "PAYHERE_DRIVER"]) {
      expect(message).toContain(fragment);
    }
  });

  it("refuses PayHere sandbox in production but allows it in staging", () => {
    expect(problems({ ...PRODUCTION, PAYHERE_MODE: "sandbox" })).toContain("PAYHERE_MODE");
    expect(problems({ ...PRODUCTION, APP_ENV: "staging", PAYHERE_MODE: "sandbox" })).toBe("");
  });

  it("accepts PAYHERE_MODE=disabled in production without any PayHere settings", () => {
    const { PAYHERE_MERCHANT_ID: _m, PAYHERE_MERCHANT_SECRET: _s, PAYHERE_APP_ID: _a, PAYHERE_APP_SECRET: _as, ...withoutPayHere } = PRODUCTION;
    expect(problems({ ...withoutPayHere, PAYHERE_MODE: "disabled", PAYHERE_DRIVER: "fake" })).toBe("");
    expect(problems({ ...withoutPayHere, PAYHERE_MODE: "disabled" })).toBe("");
    expect(problems({ ...withoutPayHere, PAYHERE_MODE: "live" })).toContain("PAYHERE_MERCHANT_SECRET is required");
  });

  it("requires the Turnstile keys when deployed, and both together everywhere", () => {
    const { TURNSTILE_SITE_KEY: _site, TURNSTILE_SECRET_KEY: _secret, ...withoutKeys } = PRODUCTION;
    expect(problems(withoutKeys)).toContain("TURNSTILE_SECRET_KEY is required");
    expect(problems({ ...withoutKeys, APP_ENV: "staging" })).toContain("TURNSTILE_SITE_KEY is required");
    expect(problems({ TURNSTILE_SITE_KEY: "0x4AAAAAAAsitekey" })).toContain("must be set together");
    expect(parseEnv({}).TURNSTILE_SECRET_KEY).toBeUndefined();
  });

  it("refuses Cloudflare's Turnstile test keys in production but allows them in staging", () => {
    const testKeys = { TURNSTILE_SITE_KEY: "1x00000000000000000000AA", TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" };
    expect(problems({ ...PRODUCTION, ...testKeys })).toContain("test keys");
    expect(problems({ ...PRODUCTION, ...testKeys, APP_ENV: "staging" })).toBe("");
  });

  it("refuses a non-https APP_URL when deployed", () => {
    expect(problems({ ...PRODUCTION, APP_URL: "http://secretlife.lk" })).toContain("APP_URL");
  });

  it("requires the credentials of a selected driver in every environment", () => {
    expect(problems({ STORAGE_DRIVER: "r2" })).toContain("R2_ACCESS_KEY_ID");
    expect(problems({ EMAIL_DRIVER: "resend" })).toContain("RESEND_API_KEY");
    expect(problems({ PAYHERE_DRIVER: "http" })).toContain("PAYHERE_MERCHANT_SECRET");
  });

  it("refuses an ADMIN_ALERT_EMAIL that is not an email address", () => {
    expect(problems({ ADMIN_ALERT_EMAIL: "not-an-email" })).toContain("ADMIN_ALERT_EMAIL");
  });

  it("leaves ADMIN_ALERT_EMAIL optional in development", () => {
    expect(parseEnv({}).ADMIN_ALERT_EMAIL).toBeUndefined();
  });

  it.each(["a2V5", "not base64!", "A".repeat(42)])("refuses an AUTH_SECRET shorter than 32 bytes or not base64: %s", (secret) => {
    expect(problems({ AUTH_SECRET: secret })).toContain("AUTH_SECRET");
  });

  it.each(["a2V5", "not base64!", "A".repeat(43)])("refuses an AUTH_ENCRYPTION_KEY that isn't base64 of 32 bytes: %s", (key) => {
    expect(problems({ AUTH_ENCRYPTION_KEY: key })).toContain("AUTH_ENCRYPTION_KEY");
  });

  it("refuses a short CRON_SECRET", () => {
    expect(problems({ CRON_SECRET: "short" })).toContain("CRON_SECRET");
  });

  it("never includes secret values in the error", () => {
    const message = problems({ ...PRODUCTION, CRON_SECRET: "tooshort-but-secret" });
    expect(message).not.toContain("tooshort-but-secret");
    expect(message).not.toContain("merchant-secret");
  });
});
