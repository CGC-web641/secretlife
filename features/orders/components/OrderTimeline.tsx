"use client";
import { useId, useState } from "react";
import { formatDateTime } from "@/lib/format";
import type { OrderTimelineEntryDto } from "@/shared/schemas/orders";
import type { OrderActionSet } from "../order-actions";
import { eventLabel } from "../stages";
import { useOrderAction } from "./useOrderAction";

export interface OrderTimelineProps {
  readonly orderId: string;
  readonly entries: readonly OrderTimelineEntryDto[];
  readonly actions: OrderActionSet;
  readonly onConflict: () => void;
}

/** What happened to the order, newest first, and a form for internal notes (staff only). */
export function OrderTimeline({ orderId, entries, actions, onConflict }: OrderTimelineProps) {
  const id = useId();
  const runner = useOrderAction(onConflict);
  const [added, setAdded] = useState<readonly OrderTimelineEntryDto[]>([]);
  const [text, setText] = useState("");
  const all = [...entries, ...added].toReversed();
  const submit = () => void runner.run(() => actions.addNote({ orderId, text }), (note) => { setAdded((list) => [...list, note]); setText(""); });

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-lg border p-4">
      <h3 id={`${id}-title`} className="text-xs font-medium uppercase tracking-wider text-neutral-600">Timeline &amp; notes</h3>
      <form className="mt-3 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label htmlFor={`${id}-note`} className="sr-only">Internal note</label>
        <textarea id={`${id}-note`} rows={2} className="input" maxLength={2000} value={text} placeholder="Add an internal note (the customer never sees it)" onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="abtn-light self-start" disabled={runner.busy || !text.trim()}>Add note</button>
        {runner.error && <p role="alert" className="text-sm text-blush-deep">{runner.error}</p>}
      </form>
      <ol className="mt-4 space-y-3 text-sm">
        {all.map((entry) => (
          <li key={entry.id} className="border-l-2 pl-3">
            <p className="font-medium">{eventLabel(entry.type)} <span className="text-xs font-normal text-neutral-600">· {formatDateTime(entry.at)} · {entry.actorType}</span></p>
            {entry.text && <p className="whitespace-pre-line break-words text-neutral-700">{entry.text}</p>}
          </li>
        ))}
        {all.length === 0 && <li className="text-neutral-600">Nothing yet.</li>}
      </ol>
    </section>
  );
}
