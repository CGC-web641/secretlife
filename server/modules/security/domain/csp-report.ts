import "server-only";
import { z } from "zod";

// CSP violation reports (prompt 15, SEC-3.3): both wire formats, normalised and stripped of
// anything personal. Pure.

/** A report as stored: directive, what was blocked and where, never query strings or tokens. */
export interface CspReport {
  readonly directive: string;
  readonly blockedUri: string;
  readonly documentUri: string;
}

/** At most this many reports are taken from one request (a batch can hold several). */
export const MAX_REPORTS_PER_REQUEST = 20;
const MAX_TEXT = 300;

const ReportingApiBody = z.object({
  effectiveDirective: z.string().optional(),
  blockedURL: z.string().optional(),
  documentURL: z.string().optional(),
});
/** `application/reports+json` (Reporting API): an array of reports. */
const ReportingApi = z.array(z.object({ type: z.string(), body: ReportingApiBody.optional() }));
/** `application/csp-report` (report-uri): one report. */
const LegacyReport = z.object({
  "csp-report": z.object({
    "effective-directive": z.string().optional(),
    "violated-directive": z.string().optional(),
    "blocked-uri": z.string().optional(),
    "document-uri": z.string().optional(),
  }),
});

/** Path segments that carry secrets or identifiers (proof tokens, invite links, order numbers). */
const MASKED_PATHS: readonly [RegExp, string][] = [
  [/^\/proof\/[^/]+/u, "/proof/[token]"],
  [/^\/admin\/(invite|reset)\/[^/]+/u, "/admin/$1/[token]"],
  [/^\/account\/orders\/[^/]+/u, "/account/orders/[number]"],
  [/^\/admin\/customers\/[^/]+/u, "/admin/customers/[id]"],
];
/** Anything else that looks like a token: a long base64url run. */
const LONG_SEGMENT = /\/[A-Za-z0-9_-]{24,}(?=\/|$)/gu;

function maskPath(path: string): string {
  const known = MASKED_PATHS.reduce((p, [pattern, replacement]) => p.replace(pattern, replacement), path);
  return known.replace(LONG_SEGMENT, "/[redacted]");
}

/** `origin + path` with tokens masked; keywords (`inline`, `eval`) and bare schemes (`data`) as given. */
export function cleanUri(raw: string | undefined): string {
  const value = (raw ?? "").trim();
  if (value === "") return "none";
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return url.protocol.replace(":", "");
    return `${url.origin}${maskPath(url.pathname)}`.slice(0, MAX_TEXT);
  } catch {
    return value.replace(/[^a-z-]/giu, "").slice(0, 40) || "unknown";
  }
}

/** The directive's name only ("script-src-elem 'self'" → "script-src-elem"). */
export function cleanDirective(raw: string | undefined): string {
  const name = (raw ?? "").trim().split(/\s+/u)[0] ?? "";
  return /^[a-z-]{1,60}$/u.test(name) ? name : "unknown";
}

const report = (directive: string | undefined, blocked: string | undefined, document: string | undefined): CspReport => ({
  directive: cleanDirective(directive), blockedUri: cleanUri(blocked), documentUri: cleanUri(document),
});

/** The CSP violations in a request body of either format; anything else yields none. */
export function parseCspReports(contentType: string, body: unknown): CspReport[] {
  if (contentType === "application/reports+json") {
    const parsed = ReportingApi.safeParse(body);
    if (!parsed.success) return [];
    return parsed.data
      .filter((r) => r.type === "csp-violation" && r.body)
      .slice(0, MAX_REPORTS_PER_REQUEST)
      .map((r) => report(r.body?.effectiveDirective, r.body?.blockedURL, r.body?.documentURL));
  }
  const legacy = LegacyReport.safeParse(body);
  if (!legacy.success) return [];
  const r = legacy.data["csp-report"];
  return [report(r["effective-directive"] ?? r["violated-directive"], r["blocked-uri"], r["document-uri"])];
}
