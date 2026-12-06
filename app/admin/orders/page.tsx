"use client";
import Image from "next/image";
import { useMemo, useState } from "react";
import { Copy, MapPin, Phone, Mail, Printer, Search, Truck, CheckCircle2, StickyNote } from "lucide-react";
import { formatRs, orders as seed, orderTotal, type Order } from "@/lib/data";
import { Modal, PageHeader } from "@/components/admin/ui";

const COURIERS = ["Koombiyo", "Domex", "Pronto", "Prompt Xpress", "Sri Lanka Post"];
const fmtDate = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo" });

export default function OrdersPage() {
  const [list, setList] = useState<Order[]>(seed);
  const [tab, setTab] = useState<"confirmed" | "shipped">("confirmed");
  const [q, setQ] = useState("");
  const [shipping, setShipping] = useState<Order | null>(null);
  const [courier, setCourier] = useState(COURIERS[0]);
  const [tracking, setTracking] = useState("");

  const shown = useMemo(() => list.filter((o) => o.status === tab && (o.number + o.customer.name + o.customer.phone + o.shipping.city).toLowerCase().includes(q.toLowerCase())), [list, tab, q]);
  const count = (s: Order["status"]) => list.filter((o) => o.status === s).length;

  const markShipped = () => {
    if (!shipping) return;
    setList((l) => l.map((o) => (o.id === shipping.id ? { ...o, status: "shipped", shipment: { courier, tracking, shippedAt: new Date().toISOString() } } : o)));
    setShipping(null); setTracking("");
  };

  return (
    <>
      <PageHeader title="Orders" subtitle="Confirmed orders ready to pack and ship. Shipped orders move to their own tab." />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl border bg-white p-1">
          <TabBtn active={tab === "confirmed"} onClick={() => setTab("confirmed")} label="Confirmed · To ship" n={count("confirmed")} dot="bg-blush" />
          <TabBtn active={tab === "shipped"} onClick={() => setTab("shipped")} label="Shipped" n={count("shipped")} dot="bg-sage-deep" />
        </div>
        <div className="relative ml-auto"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" /><input className="input w-72 pl-9" placeholder="Search order #, name, phone, city" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>

      <div className="space-y-4">
        {shown.map((o) => <OrderCard key={o.id} o={o} onShip={() => setShipping(o)} />)}
        {!shown.length && <div className="card p-12 text-center text-sm text-neutral-500">{tab === "confirmed" ? "All caught up — no orders waiting to ship." : "No shipped orders yet."}</div>}
      </div>

      <Modal open={!!shipping} onClose={() => setShipping(null)} title={`Ship order #${shipping?.number}`}
        footer={<><button className="abtn-light" onClick={() => setShipping(null)}>Cancel</button><button className="abtn-dark" onClick={markShipped} disabled={!tracking}><Truck size={16} /> Mark as shipped</button></>}>
        {shipping && (
          <div className="space-y-5">
            <div className="rounded-lg bg-neutral-50 p-4 text-sm"><p className="font-medium">{shipping.customer.name}</p><p className="text-neutral-600">{addressLines(shipping).join(", ")}</p><p className="text-neutral-600">{shipping.customer.phone}</p></div>
            <div><label className="label">Courier</label><select className="input" value={courier} onChange={(e) => setCourier(e.target.value)}>{COURIERS.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div><label className="label">Tracking / waybill number</label><input className="input" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="e.g. KB55120934" /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" defaultChecked /> Notify customer by SMS / email with tracking number</label>
            {shipping.payment === "Cash on Delivery" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Cash on delivery — courier to collect <b>{formatRs(orderTotal(shipping))}</b>.</p>}
          </div>
        )}
      </Modal>
    </>
  );
}

function TabBtn({ active, onClick, label, n, dot }: { active: boolean; onClick: () => void; label: string; n: number; dot: string }) {
  return (
    <button onClick={onClick} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm ${active ? "bg-ink text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>
      <span className={`h-2 w-2 rounded-full ${dot}`} />{label}<span className={`rounded-full px-1.5 text-xs ${active ? "bg-white/20" : "bg-neutral-100"}`}>{n}</span>
    </button>
  );
}

const addressLines = (o: Order) => [o.shipping.address, o.shipping.apartment, o.shipping.city, o.shipping.district, o.shipping.postalCode].filter(Boolean) as string[];

function OrderCard({ o, onShip }: { o: Order; onShip: () => void }) {
  const subtotal = o.items.reduce((a, i) => a + i.price * i.qty, 0);
  const copy = () => navigator.clipboard?.writeText(`${o.customer.name}\n${addressLines(o).join("\n")}\n${o.customer.phone}`);
  return (
    <article className="card overflow-hidden">
      <header className="flex flex-wrap items-center gap-3 border-b bg-neutral-50/60 px-5 py-3">
        <h2 className="font-semibold">#{o.number}</h2>
        <span className="text-xs text-neutral-500">{fmtDate(o.createdAt)}</span>
        {o.status === "confirmed"
          ? <span className="badge bg-blush-soft text-blush-deep">Confirmed</span>
          : <span className="badge bg-sage-soft text-sage-deep"><CheckCircle2 size={12} className="mr-1" />Shipped</span>}
        <span className={`badge ${o.payment === "Cash on Delivery" ? "bg-amber-50 text-amber-700" : "bg-neutral-100 text-neutral-700"}`}>{o.payment}{o.payment !== "Cash on Delivery" && " · Paid"}</span>
        <span className="ml-auto font-semibold tabular-nums">{formatRs(orderTotal(o))}</span>
      </header>

      <div className="grid gap-6 p-5 md:grid-cols-[1.3fr_1fr_220px]">
        {/* Items */}
        <div>
          <p className="mb-3 text-xs font-medium uppercase tracking-wider text-neutral-500">Items</p>
          <ul className="space-y-3">
            {o.items.map((i) => (
              <li key={i.productId + i.size} className="flex items-center gap-3">
                <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded bg-cream"><Image src={i.image} alt="" fill sizes="44px" className="object-cover" /></div>
                <div className="flex-1 text-sm"><p className="font-medium">{i.name}</p><p className="text-xs text-neutral-500">{i.size} · Qty {i.qty}</p></div>
                <span className="text-sm tabular-nums">{formatRs(i.price * i.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1 border-t pt-3 text-sm">
            <div className="flex justify-between text-neutral-600"><dt>Subtotal</dt><dd className="tabular-nums">{formatRs(subtotal)}</dd></div>
            <div className="flex justify-between text-neutral-600"><dt>Shipping</dt><dd className="tabular-nums">{o.shippingFee ? formatRs(o.shippingFee) : "Free"}</dd></div>
          </dl>
        </div>

        {/* Shipping details */}
        <div className="rounded-lg border p-4 text-sm">
          <div className="mb-3 flex items-center justify-between"><p className="text-xs font-medium uppercase tracking-wider text-neutral-500">Ship to</p><button onClick={copy} className="flex items-center gap-1 text-xs text-neutral-500 hover:text-ink"><Copy size={12} />Copy</button></div>
          <p className="font-medium">{o.customer.name}</p>
          <p className="mt-2 flex gap-2 text-neutral-700"><MapPin size={15} className="mt-0.5 shrink-0 text-neutral-400" /><span>{addressLines(o).map((l) => <span key={l} className="block">{l}</span>)}</span></p>
          <p className="mt-2 flex items-center gap-2 text-neutral-700"><Phone size={15} className="text-neutral-400" /><a href={`tel:${o.customer.phone.replace(/\s/g, "")}`} className="hover:underline">{o.customer.phone}</a></p>
          <p className="mt-1 flex items-center gap-2 text-neutral-700"><Mail size={15} className="text-neutral-400" />{o.customer.email}</p>
          {o.note && <p className="mt-3 flex gap-2 rounded bg-amber-50 p-2 text-xs text-amber-800"><StickyNote size={14} className="shrink-0" />{o.note}</p>}
        </div>

        {/* Actions / shipment */}
        <div className="flex flex-col gap-2">
          {o.status === "confirmed" ? (
            <>
              <button onClick={onShip} className="abtn-dark justify-center"><Truck size={16} /> Mark as shipped</button>
              <button onClick={() => window.print()} className="abtn-light justify-center"><Printer size={16} /> Print packing slip</button>
            </>
          ) : (
            <div className="rounded-lg bg-sage-soft p-4 text-sm">
              <p className="text-xs font-medium uppercase tracking-wider text-sage-deep">Shipment</p>
              <p className="mt-2"><span className="text-neutral-500">Courier:</span> {o.shipment?.courier}</p>
              <p><span className="text-neutral-500">Tracking:</span> <span className="font-mono">{o.shipment?.tracking}</span></p>
              <p><span className="text-neutral-500">Shipped:</span> {o.shipment && fmtDate(o.shipment.shippedAt)}</p>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
