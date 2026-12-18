import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { cspReports, outbox, securityCounters } from "@/server/db/schema";
import type { AdminUserId } from "@/server/domain/ids";
import type { Actor } from "@/server/domain/request-context";
import { ForbiddenError } from "@/server/lib/errors";
import { FLOOD_THRESHOLD, OTP_SPIKE_THRESHOLD } from "@/server/modules/security";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompts 15 and 17: CSP reports, security counters and the abuse alerts.

let testDb: TestDb;
let c: TestContainer;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  c = createTestContainer(testDb.db, { now: "2026-12-17T10:03:00Z" });
});

const SYSTEM: Actor = { type: "system", job: "test" };
const OWNER: Actor = { type: "admin", id: "00000000-0000-4000-8000-000000000001" as AdminUserId, role: "owner" };
const system = () => testRequestContext(SYSTEM);

const legacy = (directive: string, blocked: string, document = "https://secretlife.lk/proof/abcDEF123secretTOKENvalue456789") => ({
  "csp-report": { "effective-directive": directive, "blocked-uri": blocked, "document-uri": `${document}?email=a@b.c` },
});

const alerts = (type: string) => testDb.db.select().from(outbox).where(eq(outbox.type, type));

describe("CspReportService", () => {
  it("stores cleaned reports, deduplicated with a count, never query strings or tokens", async () => {
    const body = legacy("script-src-elem", "https://evil.example/x.js?session=1");
    await c.security.cspReports.receive("application/csp-report", body);
    await c.security.cspReports.receive("application/csp-report", body);
    const rows = await testDb.db.select().from(cspReports);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ directive: "script-src-elem", blockedUri: "https://evil.example/x.js", documentUri: "https://secretlife.lk/proof/[token]", count: 2 });
  });

  it("alerts the owner once per new directive, not per report", async () => {
    await c.security.cspReports.receive("application/csp-report", legacy("img-src", "https://a.example/1.png"));
    await c.security.cspReports.receive("application/csp-report", legacy("img-src", "https://b.example/2.png"));
    await c.security.cspReports.receive("application/csp-report", legacy("connect-src", "https://c.example/api"));
    expect(await alerts("alert.csp_new_directive")).toHaveLength(2);
    const [first] = await alerts("alert.csp_new_directive");
    expect(first?.payload).toEqual({ directive: "img-src", blockedHost: "a.example" });
  });

  it("reads the Reporting API format and ignores other report types", async () => {
    const body = [
      { type: "csp-violation", body: { effectiveDirective: "style-src", blockedURL: "inline", documentURL: "https://secretlife.lk/" } },
      { type: "deprecation", body: {} },
    ];
    expect(await c.security.cspReports.receive("application/reports+json", body)).toBe(1);
    expect(await c.security.cspReports.receive("application/reports+json", { nope: true })).toBe(0);
  });
});

describe("SecurityCounterService", () => {
  it("adds flushed counts to the 10-minute window", async () => {
    await c.security.counters.flush(system(), { rate_limited: 5, otp_sent: 2 });
    await c.security.counters.flush(system(), { rate_limited: 3 });
    const rows = await testDb.db.select().from(securityCounters);
    expect(rows.map((r) => [r.event, r.windowStart.toISOString(), r.count]).sort()).toEqual([
      ["otp_sent", "2026-12-17T10:00:00.000Z", 2],
      ["rate_limited", "2026-12-17T10:00:00.000Z", 8],
    ]);
  });

  it("totals rate limits over 24 hours and codes sent over the last hour, for staff only", async () => {
    await c.security.counters.flush(system(), { rate_limited: 4, otp_sent: 9 });
    c.ports.clock.advance(2 * 60 * 60_000);
    await c.security.counters.flush(system(), { rate_limited: 1, otp_sent: 1 });
    await expect(c.security.counters.totals(testRequestContext(OWNER))).resolves.toEqual({ rateLimited24h: 5, otpSentLastHour: 1 });
    await expect(c.security.counters.totals(testRequestContext())).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("accepts flushes only from the system", async () => {
    await expect(c.security.counters.flush(testRequestContext(OWNER), { rate_limited: 1 })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("SecurityAlertService", () => {
  it("raises nothing below the thresholds", async () => {
    await c.security.counters.flush(system(), { rate_limited: FLOOD_THRESHOLD, otp_sent: OTP_SPIKE_THRESHOLD });
    await expect(c.security.alerts.check(system())).resolves.toEqual({ flood: false, otpSpike: false });
    expect(await testDb.db.select().from(outbox)).toHaveLength(0);
  });

  it("raises the flood and OTP-spike alerts once an hour at most", async () => {
    await c.security.counters.flush(system(), { rate_limited: FLOOD_THRESHOLD + 1, otp_sent: OTP_SPIKE_THRESHOLD + 1 });
    await expect(c.security.alerts.check(system())).resolves.toEqual({ flood: true, otpSpike: true });
    await c.security.alerts.check(system());
    expect(await alerts("security.flood")).toHaveLength(1);
    expect(await alerts("security.otp_spike")).toHaveLength(1);
    const [flood] = await alerts("security.flood");
    expect(flood?.payload).toEqual({ rejected: FLOOD_THRESHOLD + 1, minutes: 10 });
  });

  it("is for the system only", async () => {
    await expect(c.security.alerts.check(testRequestContext(OWNER))).rejects.toBeInstanceOf(ForbiddenError);
  });
});
