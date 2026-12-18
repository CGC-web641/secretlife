import "server-only";
import { NotFoundError } from "@/server/lib/errors";
import { JOB_NAMES, type JobName } from "@/shared/schemas/jobs";
import type { Job } from "./ports";

/** The jobs by name (open/closed: a new job is a new class registered here). */
export class JobRegistry {
  private readonly byName: ReadonlyMap<string, Job>;

  constructor(jobs: readonly Job[]) {
    this.byName = new Map(jobs.map((job) => [job.name, job]));
    if (this.byName.size !== jobs.length) throw new Error("Duplicate job name in the registry");
  }

  /** @throws NotFoundError for a name that isn't a registered job. */
  get(name: string): Job {
    const job = this.byName.get(name);
    if (!job) throw new NotFoundError("No such job.");
    return job;
  }

  has(name: string): name is JobName {
    return this.byName.has(name) && (JOB_NAMES as readonly string[]).includes(name);
  }

  names(): readonly JobName[] {
    return JOB_NAMES.filter((name) => this.byName.has(name));
  }
}
