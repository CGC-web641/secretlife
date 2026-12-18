import "server-only";
import { ForbiddenError, ValidationError } from "@/server/lib/errors";

/** A `Request`, or just its headers (server actions only get the headers). */
export interface HasHeaders {
  readonly headers: Headers;
}

/** Default for responses that carry personal or per-request data (API-6). */
export const NO_STORE = "private, no-store";

/** JSON response with `Cache-Control: private, no-store` unless overridden. */
export function jsonResponse(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", NO_STORE);
  return Response.json(data, { ...init, headers });
}

/**
 * Same-origin check for state-changing requests (API-2). Accepts the request when its
 * `Origin` matches the app origin; falls back to `Sec-Fetch-Site` when Origin is absent.
 * The PayHere notify and cron routes authenticate by signature instead and skip this.
 */
export function assertSameOrigin(request: HasHeaders, appUrl: string): void {
  const expected = new URL(appUrl).origin;
  const origin = request.headers.get("origin");
  if (origin !== null) {
    if (origin === expected) return;
    throw new ForbiddenError();
  }
  if (request.headers.get("sec-fetch-site") === "same-origin") return;
  throw new ForbiddenError();
}

/**
 * Reads and parses a JSON body, refusing anything larger than `maxBytes` (API-4). The size
 * is checked on the bytes actually read, so a missing or false Content-Length can't bypass it.
 */
export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  const tooLarge = new ValidationError("The request is too large.");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw tooLarge;
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > maxBytes) throw tooLarge;
  try {
    return JSON.parse(new TextDecoder().decode(buffer)) as unknown;
  } catch {
    throw new ValidationError("The request body isn't valid JSON.");
  }
}

/** Client IP as reported by Cloudflare. Undefined outside Cloudflare (e.g. tests). */
export function clientIp(request: HasHeaders): string | undefined {
  return request.headers.get("cf-connecting-ip") ?? undefined;
}
