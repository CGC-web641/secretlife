import "server-only";
import { extendDeps } from "@/server/lib/lazy-deps";
import { DrizzleCspReportRepository, DrizzleSecurityCounterRepository } from "./infra/drizzle-security.repository";
import { CspReportService, SecurityAlertService, SecurityCounterService, type SecurityDeps } from "./security.service";

// Public surface of the security module (prompts 15 and 17): CSP reports, the security counters
// and the abuse alerts.
export { MAX_REPORTS_PER_REQUEST, parseCspReports, type CspReport } from "./domain/csp-report";
export { CspReportService, FLOOD_THRESHOLD, OTP_SPIKE_THRESHOLD, SecurityAlertService, SecurityCounterService, type SecurityTotals } from "./security.service";

export interface SecurityServices {
  readonly cspReports: CspReportService;
  readonly counters: SecurityCounterService;
  readonly alerts: SecurityAlertService;
}

export type SecurityModuleDeps = Omit<SecurityDeps, "reports" | "counters">;

export function createSecurityModule(deps: SecurityModuleDeps): SecurityServices {
  const d = extendDeps(deps, { reports: new DrizzleCspReportRepository(), counters: new DrizzleSecurityCounterRepository() });
  return { cspReports: new CspReportService(d), counters: new SecurityCounterService(d), alerts: new SecurityAlertService(d) };
}
