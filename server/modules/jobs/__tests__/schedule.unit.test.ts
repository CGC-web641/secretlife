import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { JOB_NAMES } from "@/shared/schemas/jobs";
import { addCounts, drain, MAX_BATCHES, TimeBudget } from "../domain/budget";
import { distinctCrons, JOB_SCHEDULES, jobsForCron } from "../domain/schedule";

// Prompt 12: the schedule table, wrangler's cron triggers, and the batch/time-budget helpers.

const wranglerPath = fileURLToPath(new URL("../../../../wrangler.jsonc", import.meta.url));
/** wrangler.jsonc without its comments (none of its strings contain `//`… except URLs, so strip whole-line comments only). */
const wrangler = JSON.parse(readFileSync(wranglerPath, "utf8").split("\n").filter((line) => !line.trim().startsWith("//")).join("\n")) as { triggers?: { crons?: string[] }; main?: string };

describe("schedule", () => {
  it("schedules every job exactly once", () => {
    expect(JOB_SCHEDULES.map((s) => s.job).sort()).toEqual([...JOB_NAMES].sort());
  });

  it("matches wrangler.jsonc's cron triggers exactly, and uses the custom worker entry", () => {
    expect([...(wrangler.triggers?.crons ?? [])].sort()).toEqual([...distinctCrons()].sort());
    expect(wrangler.main).toBe("worker/index.ts");
  });

  it.each([
    ["reconcile-payments", "30 20 * * *", "Daily at 02:00"],
    ["retention", "0 21 * * *", "Daily at 02:30"],
    ["proof-reminders", "0 4 * * *", "Daily at 09:30"],
    ["settlement-check", "0 22 * * SUN", "Mondays at 03:30"],
  ])("%s runs at %s UTC (%s Colombo)", (job, cron, colombo) => {
    expect(JOB_SCHEDULES.find((s) => s.job === job)).toMatchObject({ cron, colombo });
    expect(jobsForCron(cron)).toEqual([job]);
  });

  it("names weekdays instead of numbering them (Cloudflare counts 1 = Sunday to 7 = Saturday and rejects 0)", () => {
    for (const cron of distinctCrons()) expect(cron.split(" ")[4]).toMatch(/^(\*|(SUN|MON|TUE|WED|THU|FRI|SAT))$/);
  });

  it("maps an unknown cron to no jobs", () => {
    expect(jobsForCron("0 0 1 1 *")).toEqual([]);
  });
});

describe("drain", () => {
  it("stops when a batch reports no more work", async () => {
    const clock = new FakeClock();
    let n = 0;
    expect(await drain(TimeBudget.start(clock, 1000), async () => ++n < 3)).toEqual({ batches: 3, partial: false });
  });

  it("starts no batch once the budget is spent, and says the run was partial", async () => {
    const clock = new FakeClock();
    const budget = TimeBudget.start(clock, 1000);
    clock.advance(1000);
    let ran = false;
    expect(await drain(budget, async () => (ran = true))).toEqual({ batches: 0, partial: true });
    expect(ran).toBe(false);
  });

  it("caps the number of batches for a step that always reports more", async () => {
    expect(await drain(TimeBudget.start(new FakeClock(), 1000), async () => true)).toEqual({ batches: MAX_BATCHES, partial: true });
  });

  it("adds numeric counters and ignores the rest", () => {
    const into: Record<string, number | boolean | string> = { sent: 1, label: "x" };
    addCounts(into, { sent: 2, dead: 1, more: true, label: "y" });
    expect(into).toEqual({ sent: 3, dead: 1, label: "x" });
  });
});
