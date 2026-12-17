import "server-only";
import { z } from "zod";
import type { HumanVerifier } from "./types";

export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Cloudflare's documented maximum token length. */
export const TURNSTILE_TOKEN_MAX = 2048;
const TIMEOUT_MS = 3000;

const SiteverifyResponse = z.object({ success: z.boolean(), hostname: z.string().optional() });

export interface CloudflareTurnstileOptions {
  readonly secret: string;
  /** Hostnames the widget may be served on (the site's own; `example.com` too for Cloudflare's test secret). */
  readonly allowedHosts: readonly string[];
  readonly fetch: typeof fetch;
}

/**
 * Cloudflare Turnstile server-side check (prompt 17 step 3). **Fails closed:** a missing or
 * oversized token, a timeout, a network error, a non-200 answer, `success: false` or a hostname
 * that isn't ours all count as "not human".
 */
export class CloudflareTurnstile implements HumanVerifier {
  readonly enabled = true;

  constructor(private readonly options: CloudflareTurnstileOptions) {}

  async verify(token: string | undefined, ip: string | undefined): Promise<boolean> {
    if (!token || token.length > TURNSTILE_TOKEN_MAX) return false;
    const body = new URLSearchParams({ secret: this.options.secret, response: token });
    if (ip) body.set("remoteip", ip);
    try {
      const response = await this.options.fetch(TURNSTILE_VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) return false;
      const parsed = SiteverifyResponse.safeParse(await response.json());
      if (!parsed.success || !parsed.data.success) return false;
      return parsed.data.hostname !== undefined && this.options.allowedHosts.includes(parsed.data.hostname);
    } catch {
      return false;
    }
  }
}
