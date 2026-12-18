import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// The proxy reads the CSP mode from the database; these tests are about robots and redirects.
vi.mock("@/server/lib/edge-settings", () => ({ readCspEnforced: async () => false }));
import { proxy } from "@/proxy";
import { settle } from "../catalog-pages";
import { canonicalRedirect, isPrivatePath, robotsHeader } from "../seo-proxy";

// Prompt 14: X-Robots-Tag and the canonical-host redirect (proxy.ts), and 308 slug redirects.
// SITE_URL is the default canonical origin, https://www.secretlife.lk.

const request = (url: string, headers: Record<string, string> = {}) => new NextRequest(url, { headers });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("X-Robots-Tag", () => {
  it.each(["staging", "development"])("is noindex on every page of a %s host", async (env) => {
    vi.stubEnv("APP_ENV", env);
    for (const path of ["/", "/products/birthday-memory-frame", "/collections/birthday"]) {
      const response = (await proxy(request(`https://staging.secretlife.lk${path}`, { host: "staging.secretlife.lk" })));
      expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
      expect(response.status).toBe(200);
    }
  });

  it("is noindex on admin, checkout, account, token and sign-in routes in production", async () => {
    vi.stubEnv("APP_ENV", "production");
    for (const path of ["/admin", "/admin/orders", "/admin/invite/abc123", "/checkout", "/checkout/success", "/proof/tok_abc", "/account/orders/SL2052", "/login", "/reset-password", "/api/health"]) {
      const response = (await proxy(request(`https://www.secretlife.lk${path}`, { host: "www.secretlife.lk", "x-forwarded-proto": "https" })));
      expect({ path, robots: response.headers.get("X-Robots-Tag") }).toEqual({ path, robots: "noindex, nofollow" });
    }
  });

  it("leaves public pages indexable in production", async () => {
    vi.stubEnv("APP_ENV", "production");
    for (const path of ["/", "/products/birthday-memory-frame", "/collections/birthday", "/pages/shipping", "/sitemap.xml", "/accountant-gifts"]) {
      const response = (await proxy(request(`https://www.secretlife.lk${path}`, { host: "www.secretlife.lk", "x-forwarded-proto": "https" })));
      expect({ path, robots: response.headers.get("X-Robots-Tag") }).toEqual({ path, robots: null });
    }
  });

  it("treats an unreadable APP_ENV as non-production (noindex)", async () => {
    vi.stubEnv("APP_ENV", "prod");
    expect((await proxy(request("https://www.secretlife.lk/"))).headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  it("matches private prefixes by path segment", async () => {
    expect(isPrivatePath("/account")).toBe(true);
    expect(isPrivatePath("/accountant")).toBe(false);
    expect(robotsHeader("/products/x", "production")).toBeNull();
  });
});

describe("canonical host", () => {
  it("sends the apex domain to www in one 308, keeping path and query", async () => {
    vi.stubEnv("APP_ENV", "production");
    const response = (await proxy(request("https://secretlife.lk/collections/birthday?sort=newest", { host: "secretlife.lk", "x-forwarded-proto": "https" })));
    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe("https://www.secretlife.lk/collections/birthday?sort=newest");
  });

  it("sends http to https and a raw workers.dev host to the canonical host, each in a single hop", async () => {
    vi.stubEnv("APP_ENV", "production");
    const plain = (await proxy(request("http://secretlife.lk/products/frame", { host: "secretlife.lk", "x-forwarded-proto": "http" })));
    expect(plain.status).toBe(308);
    expect(plain.headers.get("Location")).toBe("https://www.secretlife.lk/products/frame");
    const workers = (await proxy(request("https://secretlife.example.workers.dev/", { host: "secretlife.example.workers.dev" })));
    expect(workers.headers.get("Location")).toBe("https://www.secretlife.lk/");
    // The target is itself canonical: no second redirect.
    expect(canonicalRedirect({ url: "https://www.secretlife.lk/products/frame", host: "www.secretlife.lk", forwardedProto: "https" }, "production", "https://www.secretlife.lk")).toBeNull();
  });

  it("doesn't redirect APIs (webhooks keep their configured URL) or anything outside production", async () => {
    vi.stubEnv("APP_ENV", "production");
    expect((await proxy(request("https://secretlife.lk/api/payhere/notify", { host: "secretlife.lk" }))).status).toBe(200);
    vi.stubEnv("APP_ENV", "staging");
    expect((await proxy(request("http://staging.secretlife.lk/", { host: "staging.secretlife.lk" }))).status).toBe(200);
  });
});

describe("slug redirects", () => {
  it("answer a permanent 308 to the current slug", async () => {
    let thrown: unknown;
    try {
      settle({ kind: "redirect", location: "/products/new-name" });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({ digest: expect.stringMatching(/^NEXT_REDIRECT;replace;\/products\/new-name;308;/u) });
  });
});
