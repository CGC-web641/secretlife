import "server-only";
import { captureException, captureMessage, type CloudflareOptions } from "@sentry/cloudflare";
import type { ErrorReporter } from "@/server/lib/error-reporting";
import { redactValue, type LogFields } from "@/server/lib/logger";
import { scrubBreadcrumb, scrubEvent } from "./sentry-scrub";

export interface SentrySettings {
  readonly dsn: string | undefined;
  /** The deployed git SHA (SENTRY_RELEASE), so an error maps to the exact commit. */
  readonly release: string | undefined;
  readonly environment: string;
}

/**
 * Options for `withSentry` (worker/index.ts). Returns undefined when no DSN is set, which leaves the
 * SDK disabled (local dev, tests, previews). Errors only: no tracing, no replay, no collected PII.
 */
export function buildSentryOptions(settings: SentrySettings): CloudflareOptions | undefined {
  if (settings.dsn === undefined) return undefined;
  return {
    dsn: settings.dsn,
    environment: settings.environment,
    ...(settings.release === undefined ? {} : { release: settings.release }),
    // SDK v11's replacement for `sendDefaultPii: false`: collect no user, cookie, header, query or body data.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
    },
    tracesSampleRate: 0,
    maxBreadcrumbs: 30,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}

function stringField(fields: LogFields, key: string): string | undefined {
  const value = fields[key];
  return typeof value === "string" ? value : undefined;
}

/**
 * Sends error-level log events to Sentry. The SDK client lives on a global carrier set up by
 * `withSentry`, so this works from the Next.js bundle too; with no client it is a no-op.
 */
export class SentryErrorReporter implements ErrorReporter {
  report(event: string, fields: LogFields): void {
    const { error, ...rest } = fields;
    const extra = redactValue(rest) as Record<string, unknown>;
    const tags: Record<string, string> = { event };
    const requestId = stringField(fields, "requestId");
    if (requestId !== undefined) tags.requestId = requestId;
    if (error instanceof Error) {
      captureException(error, { tags, extra });
      return;
    }
    captureMessage(event, { level: "error", tags, extra: { ...extra, error: redactValue(error) } });
  }
}
