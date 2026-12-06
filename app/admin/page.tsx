import Image from "next/image";
import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { ALL_SIZES, formatRs, orders, orderTotal, products, categoryById } from "@/lib/data";
import { PageHeader, Stat } from "@/components/admin/ui";

// Mock 7-day sales for the chart
const week = [
  { d: "Thu", v: 12400 }, { d: "Fri", v: 18900 }, { d: "Sat", v: 26300 }, { d: "Sun", v: 21800 },
  { d: "Mon", v: 9600 }, { d: "Tue", v: 15400 }, { d: "Wed", v: 30650 },
];

export default function OverviewPage() {
  const toShip = orders.filter((o) => o.status === "confirmed");
  const shipped = orders.filter((o) => o.status === "shipped");
  const revenue = orders.reduce((a, o) => a + orderTotal(o), 0);
  const active = products.filter((p) => p.status === "active").length;
  const lowStock = products.flatMap((p) => ALL_SIZES.filter((s) => (p.stock[s] ?? 0) <= 1).map((s) => ({ p, s, n: p.stock[s] ?? 0 }))).slice(0, 6);
  const max = Math.max(...week.map((w) => w.v));
  const weekTotal = week.reduce((a, w) => a + w.v, 0);

  return (
    <>
      <PageHeader title="Good morning 👋" subtitle="Here's what's happening at Secret Life today." />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Revenue (this month)" value={formatRs(revenue)} hint="▲ 18% vs last month" accent="sage" />
        <Stat label="Orders to ship" value={String(toShip.length)} hint="Confirmed, awaiting dispatch" accent="blush" />
        <Stat label="Shipped" value={String(shipped.length)} hint="This week" />
        <Stat label="Active products" value={String(active)} hint={`${products.length - active} in draft`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <section className="card p-5 xl:col-span-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Sales · last 7 days</h2>
            <p className="text-sm text-neutral-500">Total <span className="font-semibold text-ink tabular-nums">{formatRs(weekTotal)}</span></p>
          </div>
          <div className="mt-6 flex h-56 items-end gap-3" role="img" aria-label="Bar chart of daily sales for the last 7 days">
            {week.map((w, i) => (
              <div key={w.d} className="group flex flex-1 flex-col items-center gap-2">
                <span className="text-[11px] tabular-nums text-neutral-500 opacity-0 group-hover:opacity-100">{(w.v / 1000).toFixed(1)}k</span>
                <div className={`w-full max-w-[44px] rounded-t ${i === week.length - 1 ? "bg-blush" : "bg-neutral-800"}`} style={{ height: `${(w.v / max) * 170}px` }} />
                <span className="text-xs text-neutral-500">{w.d}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-semibold"><AlertTriangle size={16} className="text-amber-500" /> Low stock</h2>
          <ul className="mt-4 divide-y">
            {lowStock.map(({ p, s, n }) => (
              <li key={p.id + s} className="flex items-center gap-3 py-2.5">
                <div className="relative h-10 w-8 overflow-hidden rounded bg-cream"><Image src={p.images[0]} alt="" fill sizes="32px" className="object-cover" /></div>
                <div className="min-w-0 flex-1"><p className="truncate text-sm">{p.name}</p><p className="text-xs text-neutral-500">{s}</p></div>
                <span className={`badge ${n === 0 ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{n === 0 ? "Sold out" : `${n} left`}</span>
              </li>
            ))}
          </ul>
          <Link href="/admin/products" className="mt-3 inline-flex items-center gap-1 text-sm font-medium hover:underline">Manage stock <ArrowRight size={14} /></Link>
        </section>
      </div>

      <section className="card mt-6 overflow-hidden">
        <div className="flex items-center justify-between p-5"><h2 className="font-semibold">Orders awaiting shipment</h2><Link href="/admin/orders" className="text-sm font-medium hover:underline">View all</Link></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-500"><tr><th className="px-5 py-3">Order</th><th className="px-5 py-3">Customer</th><th className="px-5 py-3">City</th><th className="px-5 py-3">Items</th><th className="px-5 py-3">Payment</th><th className="px-5 py-3 text-right">Total</th></tr></thead>
            <tbody className="divide-y">
              {toShip.map((o) => (
                <tr key={o.id} className="hover:bg-neutral-50">
                  <td className="px-5 py-3 font-medium">#{o.number}</td>
                  <td className="px-5 py-3">{o.customer.name}</td>
                  <td className="px-5 py-3 text-neutral-600">{o.shipping.city}</td>
                  <td className="px-5 py-3 text-neutral-600">{o.items.reduce((a, i) => a + i.qty, 0)}</td>
                  <td className="px-5 py-3 text-neutral-600">{o.payment}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{formatRs(orderTotal(o))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-3">
        {["c1", "c2", "c3"].map((id) => {
          const c = categoryById(id)!;
          const n = products.filter((p) => p.categoryId === id).length;
          return <div key={id} className="card flex items-center justify-between p-4"><span className="text-sm">{c.name}</span><span className="text-sm text-neutral-500">{n} products</span></div>;
        })}
      </section>
    </>
  );
}
