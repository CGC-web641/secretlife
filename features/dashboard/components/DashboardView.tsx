import Image from "next/image";
import Link from "next/link";
import { CalendarClock, Images } from "lucide-react";
import { Stat } from "@/components/ui/admin";
import { PIPELINE_STAGES, stageMeta } from "@/features/orders";
import { formatLkr } from "@/shared/format";
import type { ComparisonDto, DashboardOverviewDto, DashboardRange, SecurityTotalsDto } from "@/shared/schemas/dashboard";
import { SalesChart } from "./SalesChart";

const RANGES: readonly [DashboardRange, string][] = [["7d", "Last 7 days"], ["30d", "Last 30 days"], ["month", "This month"]];

/** "▲ 12.5% vs previous 7 days", or a plain note when there's nothing to compare with. */
function changeHint(c: ComparisonDto, days: number): string {
  if (c.changePct === null) return `Nothing in the previous ${days} days`;
  const arrow = c.changePct > 0 ? "▲" : c.changePct < 0 ? "▼" : "■";
  return `${arrow} ${Math.abs(c.changePct)}% vs previous ${days} days`;
}

const pct = (value: number | null): string => (value === null ? "—" : `${value}%`);

function RangePicker({ data }: { data: DashboardOverviewDto }) {
  const { range, from, to } = data.period;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <nav aria-label="Reporting period" className="flex flex-wrap gap-2">
        {RANGES.map(([value, label]) => (
          <Link key={value} href={`?range=${value}`} aria-current={range === value ? "page" : undefined} className={range === value ? "abtn-dark" : "abtn-light"}>{label}</Link>
        ))}
      </nav>
      <form method="get" className="flex flex-wrap items-end gap-2" aria-label="Custom period">
        <input type="hidden" name="range" value="custom" />
        <label className="text-xs">From<input type="date" name="from" defaultValue={from} className="ml-1 rounded-lg border px-2 py-1.5 text-sm" /></label>
        <label className="text-xs">To<input type="date" name="to" defaultValue={to} className="ml-1 rounded-lg border px-2 py-1.5 text-sm" /></label>
        <button type="submit" className="abtn-light">Apply</button>
      </form>
    </div>
  );
}

function Kpis({ data }: { data: DashboardOverviewDto }) {
  const { pipeline, period } = data;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {data.revenue && <Stat label="Revenue (net of refunds)" value={formatLkr(data.revenue.current)} hint={changeHint(data.revenue, period.days)} accent="sage" />}
      {data.paidOrders && <Stat label="Paid orders" value={String(data.paidOrders.current)} hint={changeHint(data.paidOrders, period.days)} />}
      {data.averageOrderCents !== null && <Stat label="Average order" value={formatLkr(data.averageOrderCents)} />}
      <Stat label="Orders to design" value={String(pipeline.new)} hint={`${pipeline.awaiting_payment} awaiting payment`} accent="blush" />
      <Stat label="Awaiting customer approval" value={String(pipeline.proof_sent)} hint="Proofs sent" />
      <Stat label="In production" value={String(pipeline.production)} hint="Printing & framing" />
      <Stat label="Shipped this period" value={String(data.shippedThisPeriod)} />
      {data.customers && <Stat label="New sign-ups" value={String(data.customers.signups)} hint={`${pct(data.customers.verifiedRatePct)} verified their email`} />}
      {data.customers && <Stat label="Repeat customers" value={pct(data.customers.repeatSharePct)} hint="Of customers with a paid order, share with two or more" />}
    </div>
  );
}

function Pipeline({ counts }: { counts: DashboardOverviewDto["pipeline"] }) {
  const total = PIPELINE_STAGES.reduce((a, s) => a + counts[s], 0);
  return (
    <section aria-labelledby="pipeline-title" className="card mt-6 p-5">
      <div className="flex items-center justify-between"><h2 id="pipeline-title" className="font-semibold">Order pipeline</h2><Link href="/admin/orders" className="inline-flex min-h-10 items-center text-sm font-medium hover:underline">Open orders</Link></div>
      <ol className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {PIPELINE_STAGES.map((id, i) => (
          <li key={id} className={i === PIPELINE_STAGES.length - 1 ? "col-span-2 sm:col-span-1" : ""}>
            <Link href={`/admin/orders?stage=${id}`} className="block rounded-lg border p-4 transition hover:border-ink">
              <p className="text-xs text-neutral-600">{i + 1}. {stageMeta(id).short}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{counts[id]}<span className="sr-only"> order{counts[id] === 1 ? "" : "s"}</span></p>
              <div className="mt-3 h-1 rounded bg-neutral-100"><div className="h-1 rounded bg-neutral-800" style={{ width: `${Math.max(8, (counts[id] / Math.max(1, total)) * 100)}%` }} /></div>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function dueLabel(days: number): string {
  if (days < 0) return `${-days} day${days < -1 ? "s" : ""} late`;
  return days === 0 ? "Today" : `${days} day${days > 1 ? "s" : ""}`;
}

function Deadlines({ rows }: { rows: DashboardOverviewDto["deadlines"] }) {
  return (
    <section aria-labelledby="deadlines-title" className="card overflow-hidden xl:col-span-2">
      <h2 id="deadlines-title" className="flex items-center gap-2 p-5 font-semibold"><CalendarClock size={17} aria-hidden /> Occasion deadlines (next 14 days)</h2>
      {rows.length === 0 ? <p className="px-5 pb-5 text-sm text-neutral-600">No studio orders are due in the next 14 days.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600"><tr><th scope="col" className="px-5 py-3">Order</th><th scope="col" className="px-5 py-3">Customer</th><th scope="col" className="px-5 py-3">Occasion</th><th scope="col" className="px-5 py-3">Stage</th><th scope="col" className="px-5 py-3 text-right">Needed by</th></tr></thead>
            <tbody className="divide-y">
              {rows.map((o) => (
                <tr key={o.orderId}>
                  <td className="px-5 py-3 font-medium"><Link href={`/admin/orders?stage=${o.stage}`} className="hover:underline">#{o.number}</Link></td>
                  <td className="px-5 py-3">{o.customerName}</td>
                  <td className="px-5 py-3 text-neutral-600">{o.occasion ?? "—"}</td>
                  <td className="px-5 py-3 text-neutral-600">{stageMeta(o.stage).short}</td>
                  <td className="px-5 py-3 text-right"><span className={`badge ${o.daysLeft <= 3 ? "bg-red-50 text-red-700" : o.daysLeft <= 6 ? "bg-amber-50 text-amber-700" : "bg-neutral-100 text-neutral-700"}`}>{dueLabel(o.daysLeft)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Uploads({ items }: { items: DashboardOverviewDto["latestUploads"] }) {
  return (
    <section aria-labelledby="uploads-title" className="card p-5 xl:col-span-2">
      <h2 id="uploads-title" className="flex items-center gap-2 font-semibold"><Images size={17} aria-hidden /> Latest customer uploads</h2>
      {items.length === 0 ? <p className="mt-3 text-sm text-neutral-600">No photos are waiting for design.</p> : (
        <ul className="mt-4 flex gap-3 overflow-x-auto">
          {items.map((u) => (
            <li key={`${u.orderId}-${u.slot}`} className="shrink-0">
              <Link href={`/admin/orders?stage=${u.stage}`}>
                <div className="relative h-28 w-24 overflow-hidden rounded-lg bg-cream">
                  {u.thumbUrl && <Image src={u.thumbUrl} alt={`Photo ${u.slot} from order #${u.number}`} fill sizes="96px" className="object-cover" unoptimized />}
                </div>
                <p className="mt-1 text-xs text-neutral-600">#{u.number}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TopProducts({ items }: { items: DashboardOverviewDto["topProducts"] }) {
  return (
    <section aria-labelledby="top-title" className="card p-5">
      <h2 id="top-title" className="font-semibold">Top products this period</h2>
      {items.length === 0 ? <p className="mt-3 text-sm text-neutral-600">No paid orders in this period.</p> : (
        <ol className="mt-4 divide-y">
          {items.map((p) => (
            <li key={p.productId} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <span className="tabular-nums text-neutral-600">{p.quantity} sold{p.revenueCents !== null ? ` · ${formatLkr(p.revenueCents)}` : ""}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function PaymentMix({ data }: { data: DashboardOverviewDto }) {
  if (!data.paymentMix || !data.conversion) return null;
  const { cardCreated, cardPaid, expired } = data.conversion;
  return (
    <section aria-labelledby="mix-title" className="card p-5">
      <h2 id="mix-title" className="font-semibold">Payments</h2>
      <ul className="mt-3 space-y-1 text-sm">
        {data.paymentMix.length === 0 && <li className="text-neutral-600">No paid orders in this period.</li>}
        {data.paymentMix.map((m) => <li key={m.method} className="flex justify-between"><span>{m.method === "card" ? "Card (PayHere)" : "Bank transfer"}</span><span className="tabular-nums">{m.orders} · {m.sharePct}%</span></li>)}
      </ul>
      <p className="mt-3 text-sm text-neutral-600">Card orders paid: {cardPaid} of {cardCreated}. Lapsed unpaid: {expired}.</p>
    </section>
  );
}

/** Bot-protection counters (prompt 17): what the edge limiter turned away and how many codes went out. */
function SecurityTiles({ totals }: { totals: SecurityTotalsDto }) {
  return (
    <section aria-labelledby="security-title" className="mt-6">
      <h2 id="security-title" className="mb-3 font-semibold">Security</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Requests rate-limited" value={String(totals.rateLimited24h)} hint="Last 24 hours" />
        <Stat label="Codes emailed" value={String(totals.otpSentLastHour)} hint="Last hour (sign-up and reset codes)" />
      </div>
    </section>
  );
}

/** The admin overview. Financial cards appear only when the server sent them (the owner). */
export function DashboardView({ data, security }: { data: DashboardOverviewDto; security?: SecurityTotalsDto }) {
  return (
    <>
      <RangePicker data={data} />
      <div className="mt-4"><Kpis data={data} /></div>
      <Pipeline counts={data.pipeline} />
      <div className="mt-6 grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Deadlines rows={data.deadlines} />
        {data.salesByDay ? <SalesChart days={data.salesByDay} /> : <TopProducts items={data.topProducts} />}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <Uploads items={data.latestUploads} />
        {data.salesByDay ? <TopProducts items={data.topProducts} /> : null}
      </div>
      {data.paymentMix && <div className="mt-6 grid gap-6 xl:grid-cols-3"><PaymentMix data={data} /></div>}
      {security && <SecurityTiles totals={security} />}
      <p className="mt-6 text-xs text-neutral-600">Figures for {data.period.from} to {data.period.to} (Sri Lanka time), refreshed every minute. Revenue counts paid orders by the day they were placed.</p>
    </>
  );
}
