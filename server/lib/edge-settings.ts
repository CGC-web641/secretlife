import "server-only";
import { neon } from "@neondatabase/serverless";
import { z } from "zod";

// One-shot settings reads for proxy.ts (prompt 15). The proxy is bundled on its own, so it can't
// pull in the service container (image codecs, every module); this is a single parameterised query
// over Neon's HTTP driver, cached by the caller (createTtlFlag).

const Flag = z.boolean();

/** The `csp_enforce` setting: true only when stored as JSON `true`; missing or malformed → false. */
export async function readCspEnforced(databaseUrl: string): Promise<boolean> {
  const sql = neon(databaseUrl);
  const rows = await sql`select value from settings where key = ${"csp_enforce"} limit 1`;
  const parsed = Flag.safeParse(rows[0]?.["value"]);
  return parsed.success && parsed.data;
}
