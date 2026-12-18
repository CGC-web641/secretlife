import "server-only";
import { createFallbackLogger, createRequestContainer, type Container } from "@/server/container";
import { countRejection, edgeGuard, type EdgeGroup } from "@/server/lib/edge-guard";
import { AppError, toHttp } from "@/server/lib/errors";
import { flushSecurityCountersSoon, type AfterResponse } from "./security-counter-flush";

export interface RouteOptions {
  /** Stable route name for logs. Never log the URL path: it can contain secret tokens. */
  readonly name: string;
  /**
   * Per-IP edge budget, checked before the handler runs (guide §10.2). Required, so no route can
   * forget it. `exempt` is only for callers that are authenticated by a signature or secret and must
   * never be throttled: the PayHere notify and the cron routes.
   */
  readonly edge: EdgeGroup | "exempt";
  /** Swappable for route tests. */
  readonly createContainer?: (request: Request) => Container;
  /** Runs work after the response (Next's `after` by default): the security counter flush. */
  readonly afterResponse?: AfterResponse;
}

type Handler<C> = (request: Request, container: Container, context: C) => Promise<Response>;

function withRequestId(response: Response, requestId: string): Response {
  // Copy first: some responses (e.g. redirects) have immutable headers.
  const copy = new Response(response.body, response);
  copy.headers.set("X-Request-Id", requestId);
  return copy;
}

/** One log line per failure (expected rejections at info); 429s are counted instead of logged. */
function logFailure(options: RouteOptions, request: Request, container: Container | undefined, error: unknown): string {
  const requestId = container?.rc.requestId ?? "unavailable";
  if (countRejection(container?.ports.securityCounters, error)) return requestId;
  const log = container?.ports.log ?? createFallbackLogger();
  const fields = { route: options.name, method: request.method, requestId, error };
  if (error instanceof AppError && error.status < 500) log.info("http.request_rejected", fields);
  else log.error("http.request_failed", fields);
  return requestId;
}

/**
 * Thin-controller wrapper for route handlers (R-1): builds the per-request container, applies the
 * route's edge budget before any work, maps errors to `{ error: { code, message, requestId } }`,
 * logs each failure once, and releases per-request resources. Authorization and validation stay
 * inside the handler and service.
 */
export function handleRoute<C = unknown>(
  options: RouteOptions,
  handler: Handler<C>,
): (request: Request, context: C) => Promise<Response> {
  const build = options.createContainer ?? createRequestContainer;
  return async (request, context) => {
    let container: Container | undefined;
    try {
      container = build(request);
      if (options.edge !== "exempt") await edgeGuard(container.ports.edgeLimiter, options.edge, container.rc.ip);
      return withRequestId(await handler(request, container, context), container.rc.requestId);
    } catch (error) {
      const requestId = logFailure(options, request, container, error);
      return withRequestId(toHttp(error, requestId), requestId);
    } finally {
      if (container) flushSecurityCountersSoon(container, options.afterResponse);
      await container?.dispose();
    }
  };
}
