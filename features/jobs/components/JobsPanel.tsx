"use client";
import { useState } from "react";
import { Play } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import type { ActionResult } from "@/shared/action-result";
import type { JobName, JobOverviewDto, JobRunResultDto, JobRunStatus, JobStats } from "@/shared/schemas/jobs";

export type RunJob = (input: { readonly job: JobName }) => Promise<ActionResult<JobRunResultDto>>;

const STATUS_LABELS: Record<JobRunStatus, string> = { running: "Running", succeeded: "Done", failed: "Failed", skipped: "Skipped (already running)" };
const STATUS_STYLES: Record<JobRunStatus, string> = {
  running: "bg-sky-50 text-sky-800", succeeded: "bg-emerald-50 text-emerald-800", failed: "bg-red-50 text-red-800", skipped: "bg-amber-50 text-amber-800",
};

/** "sent 3 · dead 0 · partial no" (the run's counters, in the order the job reported them). */
export function describeStats(stats: JobStats): string {
  const parts = Object.entries(stats).map(([key, value]) => `${key} ${typeof value === "boolean" ? (value ? "yes" : "no") : value}`);
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function JobRow({ job, busy, onRun }: { job: JobOverviewDto; busy: boolean; onRun: (job: JobName) => void }) {
  const run = job.lastRun;
  return (
    <tr className="border-t align-top">
      <th scope="row" className="px-3 py-2 text-left font-normal">
        <span className="font-mono text-xs">{job.job}</span>
        <span className="block text-xs text-neutral-600">{job.description}</span>
      </th>
      <td className="px-3 py-2 text-xs">{job.schedule}<span className="block font-mono text-neutral-600">{job.cron} UTC</span></td>
      <td className="px-3 py-2">{run ? <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLES[run.status]}`}>{STATUS_LABELS[run.status]}</span> : <span className="text-xs text-neutral-600">Never run</span>}</td>
      <td className="px-3 py-2 text-xs">{run ? formatDateTime(run.startedAt) : ""}</td>
      <td className="px-3 py-2 text-xs text-neutral-700">{run ? describeStats(run.stats) : ""}{run?.error && <span className="block text-red-700">{run.error}</span>}</td>
      <td className="px-3 py-2">
        <button type="button" className="abtn-light" disabled={busy} onClick={() => onRun(job.job)} aria-label={`Run ${job.job} now`}>
          <Play size={14} aria-hidden /> Run now
        </button>
      </td>
    </tr>
  );
}

/** The owner's jobs page: each scheduled job, its last run, and "Run now". */
export function JobsPanel({ initial, run }: { initial: readonly JobOverviewDto[]; run: RunJob }) {
  const [jobs, setJobs] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  const runNow = async (job: JobName) => {
    setBusy(true);
    setNotice({ text: `Running ${job}…`, error: false });
    const result = await run({ job });
    setBusy(false);
    if (!result.ok) return setNotice({ text: result.error.message, error: true });
    const r = result.data;
    const now = new Date().toISOString();
    setJobs(jobs.map((j) => (j.job === job ? { ...j, lastRun: { status: r.status, startedAt: now, finishedAt: now, stats: r.stats, error: r.error } } : j)));
    setNotice({ text: `${job}: ${STATUS_LABELS[r.status]}. ${describeStats(r.stats)}`, error: r.status === "failed" });
  };

  return (
    <div className="space-y-4">
      {notice && <p role={notice.error ? "alert" : "status"} aria-live="polite" className={`text-sm ${notice.error ? "text-red-700" : "text-emerald-800"}`}>{notice.text}</p>}
      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Scheduled jobs and their last run</caption>
          <thead className="bg-neutral-50 text-xs uppercase tracking-wider text-neutral-600">
            <tr><th scope="col" className="px-3 py-2">Job</th><th scope="col" className="px-3 py-2">Runs (Colombo)</th><th scope="col" className="px-3 py-2">Last run</th><th scope="col" className="px-3 py-2">Started</th><th scope="col" className="px-3 py-2">Result</th><th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>{jobs.map((job) => <JobRow key={job.job} job={job} busy={busy} onRun={(name) => void runNow(name)} />)}</tbody>
        </table>
      </div>
    </div>
  );
}
