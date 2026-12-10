import "server-only";
import type { z } from "zod";
import { createFallbackLogger, type Container } from "@/server/container";
import { ANONYMOUS, type RequestContext } from "@/server/domain/request-context";
import { AppError, ok, toActionResult, UnauthorizedError, ValidationError, type ActionResult } from "@/server/lib/errors";
import { assertSameOrigin } from "@/server/lib/http";
import { parseInput } from "@/server/lib/validation";

/** Default body limit for form actions (API-4). Uploads never go through actions. */
export const ACTION_MAX_BYTES = 16 * 1024;
const TOO_LARGE = "The request is too large.";

/** The staff session cookie, as an action may read and replace it. */
export interface SessionCookie {
  get(): string | undefined;
  set(token: string): void;
  clear(): void;
}

export interface ActionContext {
  readonly container: Container;
  /** Request context whose actor comes from the session cookie (anonymous when signed out). */
  readonly rc: RequestContext;
  readonly cookie: SessionCookie;
}

export interface ActionDefinition<S extends z.ZodType, T> {
  /** Stable name for logs. */
  readonly name: string;
  readonly schema: S;
  /** `staff`: an MFA-verified staff session is required before any work (401 otherwise). */
  readonly auth: "public" | "staff";
  readonly maxBytes?: number;
  readonly handler: (ctx: ActionContext, input: z.output<S>) => Promise<T>;
}

/** What a Next server action has: the request headers, the cookie and a container factory. */
export interface ActionRuntime {
  readonly headers: Headers;
  readonly cookie: SessionCookie;
  readonly createContainer: (request: { readonly headers: Headers }) => Container;
}

const encoder = new TextEncoder();

/**
 * Turns form data into a plain object for the strict schema. Next's internal `$ACTION_` fields
 * are dropped; files and repeated keys are refused (no auth form sends either).
 */
export function formToObject(raw: unknown, maxBytes: number): unknown {
  if (!(raw instanceof FormData)) {
    if (encoder.encode(JSON.stringify(raw ?? null)).length > maxBytes) throw new ValidationError(TOO_LARGE);
    return raw;
  }
  const out: Record<string, string> = {};
  let bytes = 0;
  for (const [key, value] of raw.entries()) {
    if (key.startsWith("$ACTION")) continue;
    if (typeof value !== "string" || key in out) throw new ValidationError("Some details are missing or invalid.");
    bytes += encoder.encode(key).length + encoder.encode(value).length;
    if (bytes > maxBytes) throw new ValidationError(TOO_LARGE);
    out[key] = value;
  }
  return out;
}

/** Validates the request and resolves the actor; throws before any work is done. */
async function prepare<S extends z.ZodType, T>(
  runtime: ActionRuntime,
  definition: ActionDefinition<S, T>,
  container: Container,
  raw: unknown,
): Promise<{ readonly rc: RequestContext; readonly input: z.output<S> }> {
  assertSameOrigin({ headers: runtime.headers }, container.env.APP_URL);
  const input = parseInput(definition.schema, formToObject(raw, definition.maxBytes ?? ACTION_MAX_BYTES));
  const cookie = runtime.cookie.get();
  // No cookie, no lookup: a signed-out visitor's action never touches the session store.
  const actor = cookie ? (await container.auth.sessions.resolve(cookie)).actor : ANONYMOUS;
  if (definition.auth === "staff" && actor.type !== "admin") throw new UnauthorizedError();
  return { rc: { ...container.rc, actor }, input };
}

/** One log line per failure: expected rejections at info, everything else at error. */
function logFailure(name: string, container: Container | undefined, error: unknown): void {
  const log = container?.ports.log ?? createFallbackLogger();
  const fields = { action: name, requestId: container?.rc.requestId ?? "unavailable", error };
  if (error instanceof AppError && error.status < 500) log.info("action.rejected", fields);
  else log.error("action.failed", fields);
}

/**
 * The API contract for server actions (API-1…API-12): same-origin check, body limit, strict
 * schema, session-derived actor and authorization before any work, errors mapped to
 * `{ ok: false }` (never thrown), one log line per failure, resources released.
 */
export async function runAction<S extends z.ZodType, T>(
  runtime: ActionRuntime,
  definition: ActionDefinition<S, T>,
  raw: unknown,
): Promise<ActionResult<T>> {
  let container: Container | undefined;
  try {
    container = runtime.createContainer({ headers: runtime.headers });
    const { rc, input } = await prepare(runtime, definition, container, raw);
    return ok(await definition.handler({ container, rc, cookie: runtime.cookie }, input));
  } catch (error) {
    logFailure(definition.name, container, error);
    return toActionResult(error);
  } finally {
    await container?.dispose();
  }
}
