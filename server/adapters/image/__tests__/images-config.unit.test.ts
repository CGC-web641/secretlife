import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config.mjs";
import { IMAGES_BINDING } from "@/server/adapters/image/cloudflare-images";

interface WranglerEnv { readonly images?: { readonly binding: string }; readonly vars: Readonly<Record<string, string>> }

const wrangler = JSON.parse(
  readFileSync("wrangler.jsonc", "utf8").split("\n").filter((line) => !line.trim().startsWith("//")).join("\n"),
) as WranglerEnv & { readonly env: { readonly staging: WranglerEnv; readonly production: WranglerEnv } };

describe("image settings for deployment", () => {
  it("binds Cloudflare Images in every environment (env blocks don't inherit it)", () => {
    for (const env of [wrangler, wrangler.env.staging, wrangler.env.production]) expect(env.images?.binding).toBe(IMAGES_BINDING);
  });

  it("lets next/image load the production image domain", () => {
    const url = new URL(wrangler.env.production.vars["PUBLIC_ASSETS_URL"] ?? "");
    expect(nextConfig.images?.remotePatterns).toContainEqual({ protocol: "https", hostname: url.hostname });
  });
});
