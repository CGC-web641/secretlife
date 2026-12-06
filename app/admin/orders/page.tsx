"use client";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import {
  CalendarClock, CheckCircle2, Copy, Download, Gift, ImagePlus, Mail, MapPin, MessageCircle, Phone, RotateCcw, Search, Send, StickyNote, Truck, Wand2, X,
} from "lucide-react";
import { daysUntil, formatRs, orders as seed, orderTotal, STAGES, TEXT_FIELD_SHORT, type Order, type OrderStage, type TextField } from "@/lib/data";
import { Modal, PageHeader } from "@/components/admin/ui";

const COURIERS = ["Koombiyo", "Domex", "Pronto", "Prompt Xpress", "Sri Lanka Post"];
const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const addressLines = (o: Order) => [o.shipping.address, o.shipping.apartment, o.shipping.city, o.shipping.district, o.shipping.postalCode].filter(Boolean) as string[];

export default function OrdersPage() {
  const [list, setList] = useState<Order[]>(seed);
  const [tab, setTab] = useState<OrderStage>("new");
  const [q, setQ] = useState("");
  const [lightbox, setLightbox] = useState<{ src: string; name: string } | null>(null);
  const [proofFor, setProofFor] = useState<Order | null>(null);
  const [changesFor, setChangesFor] = useState<Order | null>(null);
  const [shipFor, setShipFor] = useState<Order | null>(null);

  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("stage") as OrderStage | null;
    if (s && STAGES.some((x) => x.id === s)) setTab(s);
  }, []);

  const shown = useMemo(() => list
    .filter((o) => o.stage === tab && (o.number + o.customer.name + o.customer.phone + o.shipping.city).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.neededBy ?? "9999").localeCompare(b.neededBy ?? "9999")), [list, tab, q]);
  const patch = (id: string, p: Partial<Order>) => setList((l) => l.map((o) => (o.id === id ? { ...o, ...p } : o)));

  return (
    <>
      <PageHeader title="Orders" subtitle="Move each order through design, customer approval, production and shipping. Sorted by occasion date." />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap rounded-xl border bg-white p-1">
          {STAGES.map((s, i) => {
            const n = list.filter((o) => o.stage === s.id).length;
            return (
              <button key={s.id} onClick={() => setTab(s.id)} className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm ${tab === s.id ? "bg-ink text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>
                <span className="text-xs opacity-50">{i + 1}</span>{s.label}
                <span className={`rounded-full px-1.5 text-xs ${tab === s.id ? "bg-white/20" : s.id === "new" && n ? "bg-blush text-white" : "bg-neutral-100"}`}>{n}</span>
              </button>
            );
          })}
        </div>
        <div className="relative ml-auto"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" /><input className="input w-64 pl-9" placeholder="Search order #, name, phone, city" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      <p className="mb-4 text-sm text-neutral-500">{STAGES.find((s) => s.id === tab)?.hint}</p>

      <div className="space-y-4">
        {shown.map((o) => (
          <OrderCard key={o.id} o={o} onPhoto={setLightbox}
            actions={<StageActions o={o}
              onStart={() => patch(o.id, { stage: "designing" })}
              onProof={() => setProofFor(o)}
              onApproved={() => patch(o.id, { stage: "production" })}
              onChanges={() => setChangesFor(o)}
              onShip={() => setShipFor(o)} />} />
        ))}
        {!shown.length && <div className="card p-12 text-center text-sm text-neutral-500">No orders in this stage.</div>}
      </div>

      {/* Photo lightbox */}
      {lightbox && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/90 p-6" onClick={() => setLightbox(null)}>
          <div className="flex items-center justify-between text-white">
            <p className="font-mono text-sm">{lightbox.name}</p>
            <div className="flex gap-2">
              <a href={lightbox.src} download={lightbox.name} onClick={(e) => e.stopPropagation()} className="abtn bg-white text-ink"><Download size={15} /> Download original</a>
              <button className="abtn text-white" aria-label="Close"><X size={20} /></button>
            </div>
          </div>
          <div className="relative mt-4 flex-1"><Image src={lightbox.src} alt={lightbox.name} fill sizes="100vw" className="object-contain" /></div>
        </div>
      )}

      <ProofModal o={proofFor} onClose={() => setProofFor(null)} onSend={(img) => { patch(proofFor!.id, { stage: "proof_sent", proof: { image: img, sentAt: new Date().toISOString(), revisions: proofFor!.proof?.revisions ?? 0 } }); setProofFor(null); setTab("proof_sent"); }} />
      <ChangesModal o={changesFor} onClose={() => setChangesFor(null)} onSave={(note) => { patch(changesFor!.id, { stage: "designing", proof: { ...changesFor!.proof!, revisions: (changesFor!.proof?.revisions ?? 0) + 1, customerNote: note } }); setChangesFor(null); }} />
      <ShipModal o={shipFor} onClose={() => setShipFor(null)} onShip={(courier, tracking) => { patch(shipFor!.id, { stage: "shipped", shipment: { courier, tracking, shippedAt: new Date().toISOString() } }); setShipFor(null); }} />
    </>
  );
}

/* ------------------------------------------------------------------ */

function OrderCard({ o, onPhoto, actions }: { o: Order; onPhoto: (p: { src: string; name: string }) => void; actions: React.ReactNode }) {
  const d = daysUntil(o.neededBy);
  const copy = () => navigator.clipboard?.writeText(`${o.customer.name}\n${addressLines(o).join("\n")}\n${o.customer.phone}`);
  const photoCount = o.items.reduce((a, i) => a + i.photos.length, 0);
  return (
    <article className="card overflow-hidden">
      <header className="flex flex-wrap items-center gap-2.5 border-b bg-neutral-50/60 px-5 py-3">
        <h2 className="font-semibold">#{o.number}</h2>
        <span className="text-xs text-neutral-500">{fmt(o.createdAt)}</span>
        {o.occasion && <span className="badge bg-blush-soft text-blush-deep">{o.occasion}</span>}
        {o.neededBy && o.stage !== "shipped" && (
          <span className={`badge gap-1 ${d! <= 3 ? "bg-red-50 text-red-700" : d! <= 6 ? "bg-amber-50 text-amber-700" : "bg-neutral-100 text-neutral-700"}`}>
            <CalendarClock size={12} /> Needed by {fmtDay(o.neededBy)} · {d! <= 0 ? "today" : `${d}d left`}
          </span>
        )}
        <span className={`badge ${o.payment === "Cash on Delivery" ? "bg-amber-50 text-amber-700" : "bg-neutral-100 text-neutral-700"}`}>{o.payment}{o.payment !== "Cash on Delivery" && " · Paid"}</span>
        {o.addOns.map((a) => <span key={a} className="badge bg-sage-soft text-sage-deep">{a}</span>)}
        <span className="ml-auto font-semibold tabular-nums">{formatRs(orderTotal(o))}</span>
      </header>

      <div className="grid gap-6 p-5 lg:grid-cols-[1.5fr_1fr_240px]">
        {/* Items + customer photos */}
        <div className="space-y-5">
          {o.items.map((it, idx) => (
            <div key={idx} className="rounded-lg border p-4">
              <div className="flex gap-3">
                <div className="relative h-16 w-[52px] shrink-0 overflow-hidden rounded bg-cream"><Image src={it.image} alt="" fill sizes="52px" className="object-cover" /></div>
                <div className="flex-1 text-sm">
                  <p className="font-medium">{it.name}</p>
                  <p className="text-xs text-neutral-500">{it.sizeLabel} · {it.colour} · Qty {it.qty}</p>
                </div>
                <span className="text-sm tabular-nums">{formatRs(it.price * it.qty)}</span>
              </div>

              {it.photos.length > 0 && (
                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between text-xs font-medium uppercase tracking-wider text-neutral-500">
                    <span>Customer photos ({it.photos.length})</span>
                    <a href={it.photos[0]} download className="flex items-center gap-1 normal-case tracking-normal text-neutral-600 hover:text-ink"><Download size={13} /> Download all</a>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {it.photos.map((ph, k) => {
                      const name = `${o.number}_item${idx + 1}_photo${k + 1}.jpg`;
                      return (
                        <button key={k} onClick={() => onPhoto({ src: ph, name })} className="group relative h-24 w-20 overflow-hidden rounded-md border" title={name}>
                          <Image src={ph} alt={name} fill sizes="80px" className="object-cover transition group-hover:scale-105" />
                          <span className="absolute bottom-0 inset-x-0 bg-black/50 py-0.5 text-[10px] text-white">#{k + 1}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {Object.keys(it.personalisation).length > 0 && (
                <dl className="mt-4 grid grid-cols-[80px_1fr] gap-x-3 gap-y-1.5 rounded-md bg-cream/70 p-3 text-sm">
                  {(Object.entries(it.personalisation) as [TextField, string][]).map(([k, v]) => (
                    <div key={k} className="contents"><dt className="text-neutral-500">{TEXT_FIELD_SHORT[k]}</dt><dd className="font-medium">“{v}”</dd></div>
                  ))}
                </dl>
              )}
              {it.instructions && <p className="mt-3 flex gap-2 rounded bg-amber-50 p-2 text-xs text-amber-800"><StickyNote size={14} className="shrink-0" />{it.instructions}</p>}
              {it.photos.length === 0 && Object.keys(it.personalisation).length === 0 && <p className="mt-3 text-xs text-neutral-500">Ready-made — no personalisation.</p>}
            </div>
          ))}
          {o.giftMessage && <p className="flex gap-2 rounded-lg border border-dashed p-3 text-sm text-neutral-700"><Gift size={16} className="shrink-0 text-blush" /> Gift card: “{o.giftMessage}”</p>}
          {photoCount > 0 && <p className="text-xs text-neutral-400">{photoCount} photo{photoCount > 1 ? "s" : ""} uploaded by the customer at checkout.</p>}
        </div>

        {/* Shipping details */}
        <div className="h-fit rounded-lg border p-4 text-sm">
          <div className="mb-3 flex items-center justify-between"><p className="text-xs font-medium uppercase tracking-wider text-neutral-500">Ship to</p><button onClick={copy} className="flex items-center gap-1 text-xs text-neutral-500 hover:text-ink"><Copy size={12} />Copy</button></div>
          <p className="font-medium">{o.customer.name}</p>
          <p className="mt-2 flex gap-2 text-neutral-700"><MapPin size={15} className="mt-0.5 shrink-0 text-neutral-400" /><span>{addressLines(o).map((l) => <span key={l} className="block">{l}</span>)}</span></p>
          <p className="mt-2 flex items-center gap-2 text-neutral-700"><Phone size={15} className="text-neutral-400" /><a href={`tel:${o.customer.phone.replace(/\s/g, "")}`} className="hover:underline">{o.customer.phone}</a></p>
          <p className="mt-1 flex items-center gap-2 text-neutral-700"><Mail size={15} className="text-neutral-400" />{o.customer.email}</p>
          <a href={`https://wa.me/94${o.customer.phone.replace(/\s/g, "").slice(1)}`} target="_blank" rel="noopener" className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[#25D366]/10 px-2.5 py-1.5 text-xs font-medium text-[#128C7E]"><MessageCircle size={13} /> WhatsApp customer</a>
        </div>

        {/* Stage actions */}
        <div className="flex flex-col gap-2">{actions}</div>
      </div>
    </article>
  );
}

function StageActions({ o, onStart, onProof, onApproved, onChanges, onShip }: {
  o: Order; onStart: () => void; onProof: () => void; onApproved: () => void; onChanges: () => void; onShip: () => void;
}) {
  const [checks, setChecks] = useState<string[]>([]);
  switch (o.stage) {
    case "new":
      return <><button onClick={onStart} className="abtn-dark justify-center"><Wand2 size={16} /> Start design</button><p className="text-xs text-neutral-500">Moves the order to “In design” so the team knows it&apos;s being worked on.</p></>;
    case "designing":
      return (
        <>
          {o.proof?.customerNote && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800"><b>Revision {o.proof.revisions}:</b> {o.proof.customerNote}</p>}
          <button onClick={onProof} className="abtn-dark justify-center"><Send size={16} /> Upload & send proof</button>
        </>
      );
    case "proof_sent":
      return (
        <>
          {o.proof && (
            <div className="rounded-lg border p-2">
              <div className="relative aspect-[4/5] overflow-hidden rounded bg-cream"><Image src={o.proof.image} alt="Proof" fill sizes="220px" className="object-cover" /></div>
              <p className="mt-2 text-xs text-neutral-500">Sent {fmt(o.proof.sentAt)} · {o.proof.revisions} revision{o.proof.revisions === 1 ? "" : "s"}</p>
            </div>
          )}
          <button onClick={onApproved} className="abtn-dark justify-center"><CheckCircle2 size={16} /> Customer approved</button>
          <button onClick={onChanges} className="abtn-light justify-center"><RotateCcw size={16} /> Changes requested</button>
        </>
      );
    case "production": {
      const steps = ["Printed", "Framed", "Quality checked", "Packed"];
      return (
        <>
          <div className="rounded-lg border p-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-neutral-500">Production checklist</p>
            {steps.map((s) => (
              <label key={s} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={checks.includes(s)} onChange={() => setChecks(checks.includes(s) ? checks.filter((x) => x !== s) : [...checks, s])} />{s}</label>
            ))}
          </div>
          <button onClick={onShip} disabled={checks.length < steps.length} className="abtn-dark justify-center disabled:opacity-40"><Truck size={16} /> Mark as shipped</button>
          {checks.length < steps.length && <p className="text-xs text-neutral-500">Tick every step to ship.</p>}
        </>
      );
    }
    case "shipped":
      return (
        <div className="rounded-lg bg-sage-soft p-4 text-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-sage-deep">Shipment</p>
          <p className="mt-2"><span className="text-neutral-500">Courier:</span> {o.shipment?.courier}</p>
          <p><span className="text-neutral-500">Tracking:</span> <span className="font-mono">{o.shipment?.tracking}</span></p>
          <p><span className="text-neutral-500">Shipped:</span> {o.shipment && fmt(o.shipment.shippedAt)}</p>
        </div>
      );
  }
}

function ProofModal({ o, onClose, onSend }: { o: Order | null; onClose: () => void; onSend: (img: string) => void }) {
  const [img, setImg] = useState<string | null>(null);
  const [via, setVia] = useState<"whatsapp" | "email">("whatsapp");
  if (!o) return null;
  const preview = img ?? (o.items[0].name.includes("Collage") ? "/placeholders/proof-3.svg" : "/placeholders/proof-1.svg");
  return (
    <Modal open onClose={onClose} title={`Send proof · #${o.number}`}
      footer={<><button className="abtn-light" onClick={onClose}>Cancel</button><button className="abtn-dark" onClick={() => onSend(preview)}><Send size={15} /> Send to customer</button></>}>
      <div className="space-y-5">
        <label className="block cursor-pointer">
          <span className="label">Design proof (watermarked JPG / PDF)</span>
          <div className="relative mx-auto aspect-[4/5] w-56 overflow-hidden rounded-lg border-2 border-dashed border-neutral-300 bg-cream">
            <Image src={preview} alt="Proof preview" fill sizes="224px" className="object-cover" unoptimized={!!img} />
            <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-white/90 py-2 text-xs"><ImagePlus size={14} /> {img ? "Replace" : "Upload proof"}</span>
          </div>
          <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) setImg(URL.createObjectURL(f)); }} />
        </label>
        <div><span className="label">Send via</span>
          <div className="flex gap-2">{(["whatsapp", "email"] as const).map((v) => <button key={v} onClick={() => setVia(v)} className={`rounded-lg border px-3 py-1.5 text-sm ${via === v ? "border-ink bg-ink text-white" : ""}`}>{v === "whatsapp" ? "WhatsApp" : "Email"}</button>)}</div>
        </div>
        <div><label className="label">Message</label>
          <textarea rows={4} className="input" defaultValue={`Hi ${o.customer.name.split(" ")[0]}! Here's the design proof for your order #${o.number}. Reply "Approved" and we'll start printing, or let us know any changes 💕 — Secret Life`} />
        </div>
      </div>
    </Modal>
  );
}

function ChangesModal({ o, onClose, onSave }: { o: Order | null; onClose: () => void; onSave: (note: string) => void }) {
  const [note, setNote] = useState("");
  if (!o) return null;
  return (
    <Modal open onClose={onClose} title={`Changes requested · #${o.number}`}
      footer={<><button className="abtn-light" onClick={onClose}>Cancel</button><button className="abtn-dark" disabled={!note} onClick={() => { onSave(note); setNote(""); }}>Send back to design</button></>}>
      <p className="text-sm text-neutral-600">Revisions used: <b>{o.proof?.revisions ?? 0} of 2 free</b></p>
      <label className="mt-4 block"><span className="label">What does the customer want changed?</span><textarea rows={4} className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Make the names bigger and use a warmer tone" /></label>
    </Modal>
  );
}

function ShipModal({ o, onClose, onShip }: { o: Order | null; onClose: () => void; onShip: (courier: string, tracking: string) => void }) {
  const [courier, setCourier] = useState(COURIERS[0]);
  const [tracking, setTracking] = useState("");
  if (!o) return null;
  return (
    <Modal open onClose={onClose} title={`Ship order #${o.number}`}
      footer={<><button className="abtn-light" onClick={onClose}>Cancel</button><button className="abtn-dark" disabled={!tracking} onClick={() => { onShip(courier, tracking); setTracking(""); }}><Truck size={16} /> Mark as shipped</button></>}>
      <div className="space-y-5">
        <div className="rounded-lg bg-neutral-50 p-4 text-sm"><p className="font-medium">{o.customer.name}</p><p className="text-neutral-600">{addressLines(o).join(", ")}</p><p className="text-neutral-600">{o.customer.phone}</p></div>
        <div><label className="label">Courier</label><select className="input" value={courier} onChange={(e) => setCourier(e.target.value)}>{COURIERS.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label className="label">Tracking / waybill number</label><input className="input" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="e.g. KB55120934" /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" defaultChecked /> Send tracking number to the customer by SMS / WhatsApp</label>
        {o.payment === "Cash on Delivery" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Cash on delivery — courier to collect <b>{formatRs(orderTotal(o))}</b>.</p>}
      </div>
    </Modal>
  );
}
