import { createFallbackLogger, createScheduledContainer, type Container } from "@/server/container";

// The cron side of the Worker (prompt 12). Kept apart from worker/index.ts so it can be tested
// without the OpenNext build output.

/** What Cloudflare passes to `scheduled()` (only the fields used here). */
export interface ScheduledEvent {
  readonly cron: string;
}

export interface WaitUntil {
  waitUntil(promise: Promise<unknown>): void;
}

export type ScheduledContainerFactory = (bindings: Readonly<Record<string, unknown>>) => Pick<Container, "jobs" | "ports" | "dispose">;

/** Runs the jobs for one cron trigger and releases the database pool. Never throws (each job's outcome is in job_runs). */
export async function runScheduled(cron: string, bindings: Readonly<Record<string, unknown>>, build: ScheduledContainerFactory = createScheduledContainer): Promise<void> {
  let container: ReturnType<ScheduledContainerFactory> | undefined;
  try {
    container = build(bindings);
    const results = await container.jobs.runner.runForCron(cron);
    container.ports.log.info("jobs.cron_done", { cron, results: results.map((r) => ({ job: r.job, status: r.status })) });
  } catch (error) {
    (container?.ports.log ?? createFallbackLogger()).error("jobs.cron_failed", { cron, error });
  } finally {
    await container?.dispose();
  }
}

/** The Worker's `scheduled()` handler: the work continues after the handler returns (`waitUntil`). */
export function createScheduledHandler(build: ScheduledContainerFactory = createScheduledContainer): (event: ScheduledEvent, env: Readonly<Record<string, unknown>>, ctx: WaitUntil) => void {
  return (event, env, ctx) => ctx.waitUntil(runScheduled(event.cron, env, build));
}
