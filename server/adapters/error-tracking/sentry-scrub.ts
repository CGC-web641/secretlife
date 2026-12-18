import "server-only";
import type { Breadcrumb, ErrorEvent, Exception, StackFrame } from "@sentry/cloudflare";
import { redactText, redactValue } from "@/server/lib/logger";

// The last line of defence before an event leaves the Worker (prompt 15, SEC-9). Sentry runs with
// the dataCollection switches all off, and the logger already redacts what it hands over; this strips anything
// the SDK collected on its own: request headers, cookies, bodies, query strings, user data, frame
// variables, and personal data inside exception messages and breadcrumbs.

/** Path segments that look like random tokens (proof links, invites, resets): 24+ url-safe characters. */
const TOKEN_SEGMENT = /^[A-Za-z0-9_-]{24,}$/u;
/** Hosts whose request breadcrumbs reveal that a customer was emailed (OTP codes, resets). */
const EMAIL_API_HOSTS = ["api.resend.com"] as const;
const SENSITIVE_BREADCRUMB = /\b(otp|verification code|one-time|reset link)\b/iu;

/** Keeps scheme, host and path; drops the query and fragment, and masks token-like path segments. */
export function scrubUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const path = url.pathname
      .split("/")
      .map((segment) => (TOKEN_SEGMENT.test(segment) ? "[token]" : segment))
      .join("/");
    return `${url.origin}${path}`;
  } catch {
    return "[unparseable-url]";
  }
}

function scrubFrame(frame: StackFrame): StackFrame {
  const { vars: _vars, ...rest } = frame;
  return rest;
}

function scrubException(exception: Exception): Exception {
  const out: Exception = { ...exception };
  if (exception.value !== undefined) out.value = redactText(exception.value);
  if (exception.stacktrace?.frames) {
    out.stacktrace = { ...exception.stacktrace, frames: exception.stacktrace.frames.map(scrubFrame) };
  }
  return out;
}

function scrubRequest(request: NonNullable<ErrorEvent["request"]>): NonNullable<ErrorEvent["request"]> {
  const out: NonNullable<ErrorEvent["request"]> = {};
  if (request.method !== undefined) out.method = request.method;
  if (request.url !== undefined) out.url = scrubUrl(request.url);
  return out;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** `beforeSend`: returns a copy of the event with personal data and secrets removed. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const { user: _user, request, extra, contexts, breadcrumbs, exception, message, ...rest } = event;
  const out: ErrorEvent = { ...rest };
  if (message !== undefined) out.message = redactText(message);
  if (request) out.request = scrubRequest(request);
  if (extra) out.extra = asRecord(redactValue(extra));
  if (contexts) out.contexts = asRecord(redactValue(contexts)) as NonNullable<ErrorEvent["contexts"]>;
  if (exception?.values) out.exception = { values: exception.values.map(scrubException) };
  if (breadcrumbs) out.breadcrumbs = breadcrumbs.map(scrubBreadcrumb).filter((crumb): crumb is Breadcrumb => crumb !== null);
  return out;
}

function isEmailApiCall(data: Record<string, unknown>): boolean {
  const url = typeof data.url === "string" ? data.url : "";
  return EMAIL_API_HOSTS.some((host) => url.includes(host));
}

/**
 * `beforeBreadcrumb`: drops breadcrumbs about customer emails (OTP sends, resets) and scrubs the
 * rest. Returns null to drop.
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  const data = asRecord(breadcrumb.data);
  if (isEmailApiCall(data)) return null;
  if (breadcrumb.message !== undefined && SENSITIVE_BREADCRUMB.test(breadcrumb.message)) return null;
  const out: Breadcrumb = { ...breadcrumb };
  if (breadcrumb.message !== undefined) out.message = redactText(breadcrumb.message);
  if (breadcrumb.data !== undefined) {
    const scrubbed = asRecord(redactValue(data));
    if (typeof data.url === "string") scrubbed.url = scrubUrl(data.url);
    out.data = scrubbed;
  }
  return out;
}
