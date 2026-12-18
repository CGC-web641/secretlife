import "server-only";
import { z } from "zod";

const Check = z.enum(["ok", "unavailable"]);

export const HealthReportSchema = z.strictObject({
  status: z.enum(["ok", "degraded"]),
  checks: z.strictObject({ database: Check }),
  time: z.iso.datetime(),
});

/** The deep check (for an external uptime monitor): the database and object storage. */
export const DeepHealthReportSchema = z.strictObject({
  status: z.enum(["ok", "degraded"]),
  checks: z.strictObject({ database: Check, storage: Check }),
  time: z.iso.datetime(),
});

export type HealthReport = z.output<typeof HealthReportSchema>;
export type DeepHealthReport = z.output<typeof DeepHealthReportSchema>;
