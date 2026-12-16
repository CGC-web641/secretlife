"use client";
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import type { ActionResult } from "@/shared/action-result";
import { OUTBOX_STATUSES, type MessageCursor, type MessageListInput, type MessageLogDto, type MessageLogEntryDto, type OutboxStatus } from "@/shared/schemas/notifications";

export interface MessageLogActions {
  readonly list: (input: MessageListInput) => Promise<ActionResult<MessageLogDto>>;
  readonly retry: (input: { readonly id: string }) => Promise<ActionResult<{ readonly id: string }>>;
}

const STATUS_LABELS: Record<OutboxStatus, string> = { pending: "Waiting", processing: "Sending", sent: "Sent", failed: "Failed", dead: "Gave up" };
const STATUS_STYLES: Record<OutboxStatus, string> = {
  pending: "bg-amber-50 text-amber-800", processing: "bg-sky-50 text-sky-800", sent: "bg-emerald-50 text-emerald-800", failed: "bg-red-50 text-red-800", dead: "bg-red-100 text-red-900",
};

function Row({ entry, onRetry, busy }: { entry: MessageLogEntryDto; onRetry: (id: string) => void; busy: boolean }) {
  return (
    <tr className="border-t align-top">
      <td className="px-3 py-2 font-mono text-xs">{entry.type}</td>
      <td className="px-3 py-2">{entry.orderNumber ? `#${entry.orderNumber}` : "—"}</td>
      <td className="px-3 py-2"><span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLES[entry.status]}`}>{STATUS_LABELS[entry.status]}</span></td>
      <td className="px-3 py-2 text-center">{entry.attempts}</td>
      <td className="px-3 py-2 text-xs text-neutral-700">{entry.lastError ?? ""}</td>
      <td className="px-3 py-2 text-xs">{formatDateTime(entry.createdAt)}</td>
      <td className="px-3 py-2 text-xs">{entry.sentAt ? formatDateTime(entry.sentAt) : entry.status === "dead" ? "" : `Next try ${formatDateTime(entry.nextAttemptAt)}`}</td>
      <td className="px-3 py-2">
        {entry.status === "dead" && (
          <button type="button" className="abtn-light" disabled={busy} onClick={() => onRetry(entry.id)} aria-label={`Retry ${entry.type}${entry.orderNumber ? ` for order ${entry.orderNumber}` : ""}`}>
            <RotateCcw size={14} aria-hidden /> Retry
          </button>
        )}
      </td>
    </tr>
  );
}

/** The owner's message log: what was sent, what is waiting, and what gave up (with retry). */
export function MessageLog({ initial, actions }: { initial: MessageLogDto; actions: MessageLogActions }) {
  const [data, setData] = useState(initial);
  const [status, setStatus] = useState<OutboxStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  const load = async (next: OutboxStatus | null, before?: MessageCursor) => {
    setBusy(true);
    const result = await actions.list({ ...(next ? { status: next } : {}), ...(before ? { before } : {}) });
    setBusy(false);
    if (!result.ok) return setNotice({ text: result.error.message, error: true });
    setStatus(next);
    setData(before ? { ...result.data, items: [...data.items, ...result.data.items] } : result.data);
  };

  const retry = async (id: string) => {
    setBusy(true);
    const result = await actions.retry({ id });
    setBusy(false);
    if (!result.ok) return setNotice({ text: result.error.message, error: true });
    setData({ ...data, items: data.items.map((item) => (item.id === id ? { ...item, status: "pending", attempts: 0, lastError: null } : item)) });
    setNotice({ text: "The message is queued again and will be sent within a few minutes.", error: false });
  };

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
        <button type="button" className="abtn-light" aria-pressed={status === null} onClick={() => void load(null)}>All</button>
        {OUTBOX_STATUSES.map((s) => (
          <button key={s} type="button" className="abtn-light" aria-pressed={status === s} onClick={() => void load(s)}>{STATUS_LABELS[s]} · {data.counts[s]}</button>
        ))}
      </div>
      {notice && <p role={notice.error ? "alert" : "status"} className={`text-sm ${notice.error ? "text-red-700" : "text-emerald-800"}`}>{notice.text}</p>}
      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Messages, newest first</caption>
          <thead className="bg-neutral-50 text-xs uppercase tracking-wider text-neutral-600">
            <tr><th scope="col" className="px-3 py-2">Type</th><th scope="col" className="px-3 py-2">Order</th><th scope="col" className="px-3 py-2">Status</th><th scope="col" className="px-3 py-2">Tries</th><th scope="col" className="px-3 py-2">Last error</th><th scope="col" className="px-3 py-2">Queued</th><th scope="col" className="px-3 py-2">Sent</th><th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {data.items.map((entry) => <Row key={entry.id} entry={entry} onRetry={(id) => void retry(id)} busy={busy} />)}
            {data.items.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-neutral-600">No messages here.</td></tr>}
          </tbody>
        </table>
      </div>
      {data.nextBefore && <button type="button" className="abtn-light" disabled={busy} onClick={() => void load(status, data.nextBefore ?? undefined)}>Load more</button>}
    </div>
  );
}
