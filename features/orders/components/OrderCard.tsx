"use client";
import { AlertTriangle, CalendarClock, ChevronDown } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { formatLkr } from "@/shared/format";
import type { OrderCardDto } from "@/shared/schemas/orders";
import { daysBetween } from "../order-actions";
import { OrderPanel, type OrderPanelProps } from "./OrderPanel";

const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const PAYMENT_LABEL: Record<OrderCardDto["paymentMethod"], string> = { card: "Card", bank: "Bank transfer" };

function DeadlineBadge({ neededBy, today }: { neededBy: string; today: string }) {
  const days = daysBetween(today, neededBy);
  const tone = days <= 3 ? "bg-red-50 text-red-700" : days <= 6 ? "bg-amber-50 text-amber-800" : "bg-neutral-100 text-neutral-700";
  const left = days < 0 ? `${-days}d late` : days === 0 ? "today" : `${days}d left`;
  return <span className={`badge gap-1 ${tone}`}><CalendarClock size={12} aria-hidden /> Needed by {dayFormat.format(new Date(`${neededBy}T00:00:00Z`))} · {left}</span>;
}

export interface OrderCardProps {
  readonly card: OrderCardDto;
  readonly today: string;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly panel: Omit<OrderPanelProps, "orderId">;
}

/** One order on the board; opening it loads the full view and its actions. */
export function OrderCard({ card, today, open, onToggle, panel }: OrderCardProps) {
  const panelId = `order-${card.id}`;
  const showDeadline = card.neededBy && card.stage !== "shipped" && card.stage !== "cancelled";
  return (
    <article className="card overflow-hidden">
      <header className="flex flex-wrap items-center gap-2.5 bg-neutral-50/60 px-5 py-3">
        <h2 className="font-semibold">#{card.number}</h2>
        <span className="text-xs text-neutral-600">{formatDateTime(card.createdAt)}</span>
        {card.occasion && <span className="badge bg-blush-soft text-blush-deep">{card.occasion}</span>}
        {showDeadline && card.neededBy && <DeadlineBadge neededBy={card.neededBy} today={today} />}
        <span className="badge bg-neutral-100 text-neutral-700">{PAYMENT_LABEL[card.paymentMethod]} · {card.paymentStatus.replaceAll("_", " ")}</span>
        {card.needsReview && <span className="badge gap-1 bg-amber-50 text-amber-800"><AlertTriangle size={12} aria-hidden /> Payment needs review</span>}
        <span className="w-full font-semibold tabular-nums sm:ml-auto sm:w-auto">{formatLkr(card.totalCents)}</span>
      </header>
      <div className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
        <span className="font-medium">{card.customerName}</span>
        <span className="text-neutral-600">{card.city}</span>
        <span className="text-neutral-600">{card.itemCount} item{card.itemCount === 1 ? "" : "s"} · {card.photoCount} photo{card.photoCount === 1 ? "" : "s"}</span>
        <button type="button" className="abtn-light ml-auto" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
          {open ? "Close" : "Open order"} <ChevronDown size={15} className={open ? "rotate-180" : ""} aria-hidden />
        </button>
      </div>
      <div id={panelId}>{open && <OrderPanel orderId={card.id} {...panel} />}</div>
    </article>
  );
}
