import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarClock, Images } from "lucide-react";
import { daysUntil, formatRs } from "@/lib/format";
import { orders, orderTotal, STAGES } from "@/features/orders";
import { PageHeader, Stat } from "@/components/ui/admin";
import { loadAsAdmin } from "@/server/http/next-admin";

const week = [
  { d: "Sun", v: 18400 }, { d: "Mon", v: 12900 }, { d: "Tue", v: 21300 }, { d: "Wed", v: 16800 },
  { d: "Thu", v: 24600 }, { d: "Fri", v: 31400 }, { d: "Sat", v: 27650 },
];

export default async function OverviewPage() {
  // Orders stay mock data until prompt 09; the top products come from the catalogue service.
  const { items: top } = await loadAsAdmin((c) => c.catalog.public.listProducts({ limit: 4 }));
  const open = orders.filter((o) => o.stage !== "shipped");
  const revenue = orders.reduce((a, o) => a + orderTotal(o), 0);
  const dueSoon = open.filter((o) => o.neededBy).sort((a, b) => a.neededBy!.localeCompare(b.neededBy!));
  const photosToday = orders.filter((o) => o.stage === "new").reduce((a, o) => a + o.items.reduce((b, i) => b + i.photos.length, 0), 0);
  const max = Math.max(...week.map((w) => w.v));

  return (
    <>
      <PageHeader title="Good morning 👋" subtitle="Here's what's happening in the studio today." />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Revenue (this month)" value={formatRs(revenue)} hint="▲ 22% vs last month" accent="sage" />
        <Stat label="New orders to design" value={String(orders.filter((o) => o.stage === "new").length)} hint={`${photosToday} customer photos waiting`} accent="blush" />
        <Stat label="Awaiting customer approval" value={String(orders.filter((o) => o.stage === "proof_sent").length)} hint="Proofs sent" />
        <Stat label="In production" value={String(orders.filter((o) => o.stage === "production").length)} hint="Printing & framing" />
      </div>

      {/* Pipeline */}
      <section className="card mt-6 p-5">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Order pipeline</h2><Link href="/admin/orders" className="inline-flex min-h-10 items-center text-sm font-medium hover:underline">Open orders</Link></div>
        <ol className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {STAGES.map((s, i) => {
            const n = orders.filter((o) => o.stage === s.id).length;
            return (
              <li key={s.id} className={i === STAGES.length - 1 ? "col-span-2 sm:col-span-1" : ""}>
                <Link href={`/admin/orders?stage=${s.id}`} className="block rounded-lg border p-4 transition hover:border-ink">
                  <p className="text-xs text-neutral-600">{i + 1}. {s.short}</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">{n}<span className="sr-only"> order{n === 1 ? "" : "s"}</span></p>
                  <div className="mt-3 h-1 rounded bg-neutral-100"><div className={`h-1 rounded ${s.id === "shipped" ? "bg-sage-deep" : s.id === "new" ? "bg-blush" : "bg-neutral-800"}`} style={{ width: `${Math.max(8, (n / orders.length) * 100)}%` }} /></div>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <section className="card overflow-hidden xl:col-span-2">
          <h2 className="flex items-center gap-2 p-5 font-semibold"><CalendarClock size={17} /> Occasion deadlines</h2>
          <div className="relative overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wider text-neutral-600"><tr><th className="px-5 py-3">Order</th><th className="px-5 py-3">Customer</th><th className="px-5 py-3">Occasion</th><th className="px-5 py-3">Stage</th><th className="px-5 py-3 text-right">Needed by</th></tr></thead>
            <tbody className="divide-y">
              {dueSoon.map((o) => {
                const d = daysUntil(o.neededBy)!;
                return (
                  <tr key={o.id} className="hover:bg-neutral-50">
                    <td className="px-5 py-3 font-medium"><Link href={`/admin/orders?stage=${o.stage}`} className="hover:underline">#{o.number}</Link></td>
                    <td className="px-5 py-3">{o.customer.name}</td>
                    <td className="px-5 py-3 text-neutral-600">{o.occasion ?? "—"}</td>
                    <td className="px-5 py-3 text-neutral-600">{STAGES.find((s) => s.id === o.stage)?.short}</td>
                    <td className="px-5 py-3 text-right"><span className={`badge ${d <= 3 ? "bg-red-50 text-red-700" : d <= 6 ? "bg-amber-50 text-amber-700" : "bg-neutral-100 text-neutral-700"}`}>{d <= 0 ? "Today" : `${d} day${d > 1 ? "s" : ""}`}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </section>

        <section className="card p-5">
          <div className="flex items-baseline justify-between"><h2 className="font-semibold">Sales · last 7 days</h2><span className="text-xs text-neutral-600">LKR</span></div>
          <div className="mt-6 flex h-48 items-end gap-2" role="img" aria-label={`Daily sales for the last 7 days: ${week.map((w) => `${w.d} ${formatRs(w.v)}`).join(", ")}`}>
            {week.map((w, i) => (
              <div key={w.d} className="group flex flex-1 flex-col items-center gap-2">
                <span className="text-[10px] tabular-nums text-neutral-600 opacity-0 group-hover:opacity-100" aria-hidden>{(w.v / 1000).toFixed(1)}k</span>
                <div className={`w-full max-w-[32px] rounded-t ${i === week.length - 1 ? "bg-blush" : "bg-neutral-800"}`} style={{ height: `${(w.v / max) * 140}px` }} />
                <span className="text-xs text-neutral-600" aria-hidden>{w.d}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <section className="card p-5 xl:col-span-2">
          <h2 className="flex items-center gap-2 font-semibold"><Images size={17} /> Latest customer uploads</h2>
          <div className="mt-4 flex gap-3 overflow-x-auto">
            {orders.filter((o) => o.stage === "new" || o.stage === "designing").flatMap((o) => o.items.flatMap((i) => i.photos.map((ph, k) => ({ ph, o, k })))).map(({ ph, o, k }) => (
              <Link key={o.id + k + ph} href={`/admin/orders?stage=${o.stage}`} className="shrink-0">
                <div className="relative h-28 w-24 overflow-hidden rounded-lg bg-cream"><Image src={ph} alt={`Photo ${k + 1} from order #${o.number}`} fill sizes="96px" className="object-cover" /></div>
                <p className="mt-1 text-xs text-neutral-600">#{o.number}</p>
              </Link>
            ))}
          </div>
        </section>
        <section className="card p-5">
          <h2 className="font-semibold">Top products</h2>
          <ul className="mt-4 divide-y">
            {top.map((p, i) => (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                <div className="relative h-11 w-9 overflow-hidden rounded bg-cream">{p.images[0] && <Image src={p.images[0].url} alt="" fill sizes="36px" className="object-cover" />}</div>
                <p className="min-w-0 flex-1 truncate text-sm">{p.name}</p>
                <span className="text-xs tabular-nums text-neutral-600">{[18, 14, 9, 7][i]} sold</span>
              </li>
            ))}
          </ul>
          <Link href="/admin/products" className="mt-1 inline-flex min-h-10 items-center gap-1 text-sm font-medium hover:underline">Manage products <ArrowRight size={14} /></Link>
        </section>
      </div>
    </>
  );
}
