import { cspReportMethodNotAllowed, cspReportRoute } from "@/server/http/csp-report-route";

// @public: browsers send CSP violation reports anonymously
// @schema: ReportingApi / LegacyReport (lenient on purpose: browsers add fields; only three are kept, cleaned)
/** CSP violation reports from browsers (see the handler). */
export const POST = cspReportRoute();
export const GET = cspReportMethodNotAllowed;
export const PUT = cspReportMethodNotAllowed;
export const PATCH = cspReportMethodNotAllowed;
export const DELETE = cspReportMethodNotAllowed;
