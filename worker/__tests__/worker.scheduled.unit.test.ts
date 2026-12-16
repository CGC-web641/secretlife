import { describe, expect, it, vi } from "vitest";
import type { JobRunResultDto } from "@/shared/schemas/jobs";
import { createScheduledHandler, runScheduled, type ScheduledContainerFactory } from "../scheduled";

// Prompt 12: the Worker's scheduled() hands Cloudflare's cron to the job runner (runner mocked).

function fakeContainer(runForCron: (cron: string) => Promise<JobRunResultDto[]>) {
  const log = { info: vi.fn(), error: vi.fn() };
  const dispose = vi.fn(async () => {});
  const container = { jobs: { runner: { runForCron } }, ports: { log }, dispose } as unknown as ReturnType<ScheduledContainerFactory>;
  return { container, log, dispose };
}

describe("scheduled()", () => {
  it("runs the jobs for the event's cron inside waitUntil, with the Worker's bindings", async () => {
    const runForCron = vi.fn(async () => [{ job: "outbox", status: "succeeded", stats: {}, error: null }] as JobRunResultDto[]);
    const { container, dispose } = fakeContainer(runForCron);
    const build = vi.fn(() => container);
    const pending: Promise<unknown>[] = [];
    const bindings = { APP_ENV: "staging", DATABASE_URL: "postgres://example.invalid/db" };

    createScheduledHandler(build)({ cron: "*/5 * * * *" }, bindings, { waitUntil: (p) => void pending.push(p) });
    expect(pending).toHaveLength(1);
    await Promise.all(pending);

    expect(build).toHaveBeenCalledWith(bindings);
    expect(runForCron).toHaveBeenCalledWith("*/5 * * * *");
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("logs and swallows a runner failure, and still releases the container", async () => {
    const { container, log, dispose } = fakeContainer(async () => { throw new Error("database down"); });
    await expect(runScheduled("0 21 * * *", {}, () => container)).resolves.toBeUndefined();
    expect(log.error).toHaveBeenCalledWith("jobs.cron_failed", expect.objectContaining({ cron: "0 21 * * *" }));
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("survives a container that can't be built (bad configuration)", async () => {
    await expect(runScheduled("0 * * * *", {}, () => { throw new Error("Invalid configuration"); })).resolves.toBeUndefined();
  });
});
