import "server-only";
import { z } from "zod";

export const HealthReportSchema = z.strictObject({
  status: z.enum(["ok", "degraded"]),
  checks: z.strictObject({ database: z.enum(["ok", "unavailable"]) }),
  time: z.iso.datetime(),
});

export type HealthReport = z.output<typeof HealthReportSchema>;
