import "server-only";
import { createFallbackLogger, createRequestContainer, type Container } from "@/server/container";
import { AppError, toHttp } from "@/server/lib/errors";

export interface RouteOptions {
  /** Stable route name for logs. Never log the URL path: it can contain secret tokens. */
  readonly name: string;
  /** Swappable for route tests. */
  readonly createContainer?: (request: Request) => Container;
}

type Handler<C> = (request: Request, container: Container, context: C) => Promise<Response>;

function withRequestId(response: Response, requestId: string): Response {
  // Copy first: some responses (e.g. redirects) have immutable headers.
  const copy = new Response(response.body, response);
  copy.headers.set("X-Request-Id", requestId);
  return copy;
}

/**
 * Thin-controller wrapper for route handlers (R-1): builds the per-request container, maps
 * errors to `{ error: { code, message, requestId } }`, logs each failure once, and releases
 * per-request resources. Authorization and validation stay inside the handler and service.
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
      return withRequestId(await handler(request, container, context), container.rc.requestId);
    } catch (error) {
      const requestId = container?.rc.requestId ?? "unavailable";
      const log = container?.ports.log ?? createFallbackLogger();
      const expected = error instanceof AppError && error.status < 500;
      const fields = { route: options.name, method: request.method, requestId, error };
      if (expected) log.info("http.request_rejected", fields);
      else log.error("http.request_failed", fields);
      return withRequestId(toHttp(error, requestId), requestId);
    } finally {
      await container?.dispose();
    }
  };
}
