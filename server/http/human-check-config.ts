import "server-only";
import { headers } from "next/headers";
import { turnstileSiteKey } from "@/server/container";
import type { HumanCheckConfig } from "@/shared/human-check";

/**
 * What a sign-in, sign-up or reset page hands its form: the Turnstile site key and the page's CSP
 * nonce, or null when Turnstile isn't configured (local development). Reading the request headers
 * makes the page dynamic, so every response carries its own nonce.
 */
export async function humanCheckConfig(): Promise<HumanCheckConfig | null> {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const siteKey = turnstileSiteKey();
  return siteKey ? { siteKey, nonce } : null;
}
