"use client";
import type { AuditEntryDto } from "@/shared/schemas/audit";
import { auditDiff } from "../diff";

const TIME = new Intl.DateTimeFormat("en-LK", { timeZone: "Asia/Colombo", dateStyle: "medium", timeStyle: "medium" });

function Details({ details }: { details: Readonly<Record<string, unknown>> }) {
  const diff = auditDiff(details);
  if (diff === null) {
    return Object.keys(details).length === 0
      ? <p className="text-xs text-neutral-600">No details.</p>
      : <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-neutral-50 p-2 text-xs">{JSON.stringify(details, null, 2)}</pre>;
  }
  if (diff.length === 0) return <p className="text-xs text-neutral-600">No change in value.</p>;
  return (
    <table className="w-full text-xs">
      <caption className="sr-only">Changes</caption>
      <thead><tr className="text-left text-neutral-600"><th scope="col" className="py-1 pr-3">Field</th><th scope="col" className="py-1 pr-3">Before</th><th scope="col" className="py-1">After</th></tr></thead>
      <tbody>
        {diff.map((row) => (
          <tr key={row.path} className="align-top">
            <th scope="row" className="py-1 pr-3 text-left font-mono font-normal">{row.path}</th>
            <td className="py-1 pr-3 font-mono"><del className="bg-red-50 text-red-800 no-underline">{row.before}</del></td>
            <td className="py-1 font-mono"><ins className="bg-emerald-50 text-emerald-900 no-underline">{row.after}</ins></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Audit entries, newest first; each row expands to its before/after diff (or raw details). */
export function AuditLogTable({ items }: { items: readonly AuditEntryDto[] }) {
  if (items.length === 0) return <p className="card p-5 text-sm text-neutral-600">No entries match these filters.</p>;
  return (
    <ul className="card divide-y">
      {items.map((entry) => (
        <li key={entry.id} className="p-4">
          <details>
            <summary className="flex min-h-10 cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <time dateTime={entry.occurredAt} className="tabular-nums text-neutral-600">{TIME.format(new Date(entry.occurredAt))}</time>
              <span className="font-mono font-medium">{entry.action}</span>
              <span>{entry.entityType}{entry.entityId ? ` · ${entry.entityId}` : ""}</span>
              <span className="text-neutral-600">{entry.actorType}{entry.actorId ? ` · ${entry.actorId}` : ""}</span>
            </summary>
            <div className="mt-3 space-y-2">
              <Details details={entry.details} />
              <p className="text-xs text-neutral-600">Request {entry.requestId}{entry.ip ? ` · IP ${entry.ip}` : ""}</p>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
