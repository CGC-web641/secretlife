"use client";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, Search, X } from "lucide-react";
import { PageHeader } from "@/components/ui/admin";
import type { CancelResultDto, OrderListDto, OrderStage, StaffOrderDto, StageChangeDto } from "@/shared/schemas/orders";
import { CONFLICT_TEXT, type OrderActionSet } from "../order-actions";
import { STAGES, stageMeta } from "../stages";
import { ExportOrders } from "./ExportOrders";
import { OrderCard } from "./OrderCard";
import type { PaymentActionSet } from "./PaymentActions";
import type { SendProofSlot } from "./StageActions";

export interface OrdersBoardProps {
  readonly initialStage: OrderStage;
  /** The first page of `initialStage`, loaded on the server. */
  readonly initial: OrderListDto;
  readonly actions: OrderActionSet;
  readonly paymentActions?: PaymentActionSet;
  /** Owner only: the CSV export form. The server checks the role again. */
  readonly canExport?: boolean;
  /** The proof uploader for orders in design (proofs feature). */
  readonly sendProof?: SendProofSlot;
  /** Extra sections in an open order (the proofs feature's version history). */
  readonly orderExtras?: (order: StaffOrderDto) => React.ReactNode;
}

type Notice = { readonly text: string; readonly stage: OrderStage | null };

function movedText(change: StageChangeDto | CancelResultDto): string {
  const refund = "refundSuggested" in change && change.refundSuggested ? " It was paid: refund it from the payment panel." : "";
  return `Order #${change.number} moved to ${stageMeta(change.stage).label}.${refund}`;
}

/** The staff orders board: stage tabs with counts, search, and each order's next steps. */
export function OrdersBoard({ initialStage, initial, actions, paymentActions, canExport = false, sendProof, orderExtras }: OrdersBoardProps) {
  const [stage, setStage] = useState(initialStage);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [conflict, setConflict] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const load = async (next: { stage: OrderStage; append?: boolean }) => {
    setLoading(true);
    const cursor = next.append ? page.nextCursor : null;
    const result = await actions.list({ stage: next.stage, ...(query.trim() ? { q: query.trim() } : {}), ...(cursor ? { cursor } : {}) });
    setLoading(false);
    if (!result.ok) return setError(result.error.message);
    setError(null);
    setPage(next.append ? { ...result.data, items: [...page.items, ...result.data.items] } : result.data);
  };
  const showStage = (next: OrderStage) => { setStage(next); setOpenId(null); setNotice(null); void load({ stage: next }); };
  const refresh = () => { setConflict(false); setVersion((v) => v + 1); void load({ stage }); };
  const onMoved = (change: StageChangeDto | CancelResultDto) => { setOpenId(null); setNotice({ text: movedText(change), stage: change.stage }); void load({ stage }); };

  return (
    <>
      <PageHeader title="Orders" subtitle="Move each order through design, customer approval, production and shipping. Sorted by occasion date." />
      {canExport && <div className="card mb-5 p-4"><ExportOrders actions={actions} today={page.today} /></div>}

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl border bg-white p-1" role="group" aria-label="Order stage">
          {STAGES.map((s) => {
            const n = page.counts[s.id];
            return (
              <button key={s.id} type="button" onClick={() => showStage(s.id)} aria-pressed={stage === s.id} className={`flex min-h-10 items-center gap-2 rounded-lg px-3.5 py-2 text-sm ${stage === s.id ? "bg-ink text-white" : "text-neutral-700 hover:bg-neutral-100"}`}>
                {s.label}
                <span className={`rounded-full px-1.5 text-xs ${stage === s.id ? "bg-white/20" : s.id === "new" && n ? "bg-blush-deep text-white" : "bg-neutral-100"}`}>{n}</span>
              </button>
            );
          })}
        </div>
        <form role="search" className="relative w-full sm:ml-auto sm:w-72" onSubmit={(e) => { e.preventDefault(); setOpenId(null); void load({ stage }); }}>
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" aria-hidden />
          <input type="search" aria-label="Search orders" className="input pl-9" placeholder="Order #, name, phone or city, then Enter" maxLength={80} value={query} onChange={(e) => setQuery(e.target.value)} />
        </form>
      </div>
      <p className="mb-4 text-sm text-neutral-600">{stageMeta(stage).hint}</p>

      {conflict && (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <AlertTriangle size={16} className="shrink-0" /><span>{CONFLICT_TEXT}</span>
          <button type="button" onClick={refresh} className="ml-auto inline-flex min-h-10 items-center gap-1 font-medium underline underline-offset-2"><RefreshCw size={14} /> Refresh</button>
        </div>
      )}
      {notice && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-sage/40 bg-sage-soft px-4 py-2.5 text-sm text-sage-deep">
          <CheckCircle2 size={16} className="shrink-0" /><span>{notice.text}</span>
          {notice.stage && <button type="button" onClick={() => notice.stage && showStage(notice.stage)} className="ml-auto inline-flex min-h-10 items-center font-medium underline underline-offset-2">View</button>}
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="grid h-10 w-10 place-items-center rounded hover:bg-white/60"><X size={14} /></button>
        </div>
      )}
      {error && <p role="alert" className="mb-4 text-sm text-blush-deep">{error}</p>}

      <div className="space-y-4" aria-busy={loading}>
        {page.items.map((card) => (
          <OrderCard key={card.id} card={card} today={page.today} open={openId === card.id} onToggle={() => setOpenId(openId === card.id ? null : card.id)}
            panel={{ version, actions, paymentActions, sendProof, orderExtras, onMoved, onConflict: () => setConflict(true) }} />
        ))}
        {!page.items.length && !loading && <div className="card p-12 text-center text-sm text-neutral-600">No orders in this stage.</div>}
        {page.nextCursor && <button type="button" className="abtn-light mx-auto" disabled={loading} onClick={() => void load({ stage, append: true })}>Load more</button>}
      </div>
    </>
  );
}
