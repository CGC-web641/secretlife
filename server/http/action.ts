import "server-only";
import type { z } from "zod";
import { createFallbackLogger, type Container } from "@/server/container";
import { ANONYMOUS, type Actor, type RequestContext } from "@/server/domain/request-context";
import { AppError, ok, toActionResult, UnauthorizedError, ValidationError, type ActionResult } from "@/server/lib/errors";
import { assertSameOrigin } from "@/server/lib/http";
import { parseInput } from "@/server/lib/validation";
import { countRejection, edgeGuard } from "@/server/lib/edge-guard";
import { requireHuman, takeHumanToken } from "@/server/lib/human-check";
import { flushSecurityCountersSoon, type AfterResponse } from "./security-counter-flush";

/** Default body limit for form actions (API-4). Uploads never go through actions. */
export const ACTION_MAX_BYTES = 16 * 1024;
const TOO_LARGE = "The request is too large.";

/** The realm's session cookie (staff or customer), as an action may read and replace it. */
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
  /**
   * Who may call it, checked before any work (401 otherwise): `staff` needs an MFA-verified staff
   * session, `customer` a customer session. Services still authorize every call themselves.
   */
  readonly auth: "public" | "staff" | "customer";
  readonly maxBytes?: number;
  /**
   * Per-IP edge budget, checked first (guide §10.2): `auth` (10/min) for sign-in, sign-up, codes and
   * resets; `write` (20/min) for submissions; `api` (100/min, the default) for everything else.
   */
  readonly edge?: "auth" | "write" | "api";
  /** True when the form carries a Turnstile token that must be verified before any database work. */
  readonly human?: boolean;
  /** True when the action queues outbox messages: they are sent right after the response. */
  readonly notifies?: boolean;
  /** Cache tags made stale by a successful call (e.g. the dashboard after an order or payment change). */
  readonly invalidates?: readonly string[];
  readonly handler: (ctx: ActionContext, input: z.output<S>) => Promise<T>;
}

/**
 * What a Next server action has: the request headers, its realm's session cookie, a container
 * factory and the realm's actor resolver. The staff area and the storefront each read only their
 * own cookie, so a customer session can never become a staff actor (or the other way round).
 */
export interface ActionRuntime {
  readonly headers: Headers;
  readonly cookie: SessionCookie;
  readonly createContainer: (request: { readonly headers: Headers }) => Container;
  readonly resolveActor: (container: Container, cookie: string) => Promise<Actor>;
  /** Schedules an outbox flush after the response (Next's `after`); absent in tests. */
  readonly flushOutbox?: () => void;
  /** Runs work after the response (Next's `after`): the security counter flush. Absent in tests. */
  readonly afterResponse?: AfterResponse;
}

const PERMITTED: Record<ActionDefinition<z.ZodType, unknown>["auth"], (actor: Actor) => boolean> = {
  public: () => true,
  staff: (actor) => actor.type === "admin",
  customer: (actor) => actor.type === "customer",
};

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
  await edgeGuard(container.ports.edgeLimiter, definition.edge ?? "api", container.rc.ip);
  assertSameOrigin({ headers: runtime.headers }, container.env.APP_URL);
  const { token, rest } = definition.human ? takeHumanToken(raw) : { token: undefined, rest: raw };
  if (definition.human) await requireHuman(container.ports.human, token, container.rc.ip);
  const input = parseInput(definition.schema, formToObject(rest, definition.maxBytes ?? ACTION_MAX_BYTES));
  const cookie = runtime.cookie.get();
  // No cookie, no lookup: a signed-out visitor's action never touches the session store.
  const actor = cookie ? await runtime.resolveActor(container, cookie) : ANONYMOUS;
  if (!PERMITTED[definition.auth](actor)) throw new UnauthorizedError();
  return { rc: { ...container.rc, actor }, input };
}

/** One log line per failure: expected rejections at info, everything else at error. 429s are counted, not logged. */
function logFailure(name: string, container: Container | undefined, error: unknown): void {
  if (countRejection(container?.ports.securityCounters, error)) return;
  const log = container?.ports.log ?? createFallbackLogger();
  const fields = { action: name, requestId: container?.rc.requestId ?? "unavailable", error };
  if (error instanceof AppError && error.status < 500) log.info("action.rejected", fields);
  else log.error("action.failed", fields);
}

/**
 * The API contract for server actions (API-1…API-12): edge rate limit, same-origin check, Turnstile
 * where the action asks for it, body limit, strict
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
    const result = ok(await definition.handler({ container, rc, cookie: runtime.cookie }, input));
    if (definition.notifies) runtime.flushOutbox?.();
    if (definition.invalidates?.length) container.ports.cache.invalidate({ tags: definition.invalidates, paths: [] });
    return result;
  } catch (error) {
    logFailure(definition.name, container, error);
    return toActionResult(error);
  } finally {
    if (container && runtime.afterResponse) flushSecurityCountersSoon(container, runtime.afterResponse);
    await container?.dispose();
  }
}
