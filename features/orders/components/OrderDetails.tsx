"use client";
import Image from "next/image";
import { useState } from "react";
import { Check, Copy, Download, EyeOff, Gift, Mail, MapPin, MessageCircle, Phone, StickyNote } from "lucide-react";
import { formatLkr } from "@/shared/format";
import { TEXT_FIELD_SHORT } from "@/shared/catalog";
import type { StaffOrderDto, StaffOrderItemDto, StaffOrderPhotoDto } from "@/shared/schemas/orders";
import { staffWhatsappAction } from "@/shared/whatsapp";
import { downloadFiles, type OrderActionSet } from "../order-actions";
import { Lightbox, type LightboxPhoto } from "./Lightbox";
import { useOrderAction } from "./useOrderAction";

const FIELD_LABELS: Readonly<Record<string, string>> = TEXT_FIELD_SHORT;

export interface OrderDetailsProps {
  readonly order: StaffOrderDto;
  readonly actions: OrderActionSet;
  readonly onConflict: () => void;
}

/** Items, customer photos and personalisation, plus who it ships to. */
export function OrderDetails({ order, actions, onConflict }: OrderDetailsProps) {
  const runner = useOrderAction(onConflict);
  const [photo, setPhoto] = useState<LightboxPhoto | null>(null);
  const openPhoto = (p: StaffOrderPhotoDto) => void runner.run(() => actions.mediaUrl({ uploadId: p.uploadId, variant: "original" }), (r) => setPhoto({ src: r.url, name: p.fileName }));
  const photoCount = order.items.reduce((sum, item) => sum + item.photos.length, 0);

  return (
    <>
      <div className="space-y-5">
        {order.items.map((item, i) => <ItemBlock key={item.id} item={item} label={order.items.length > 1 ? `Item ${i + 1} of ${order.items.length}` : null} onPhoto={openPhoto} />)}
        {order.addOns.length > 0 && <p className="text-sm text-neutral-700">Add-ons: {order.addOns.map((a) => `${a.name} (${formatLkr(a.priceCents)})`).join(", ")}</p>}
        {order.giftMessage && <p className="flex gap-2 rounded-lg border border-dashed p-3 text-sm text-neutral-700"><Gift size={16} className="shrink-0 text-blush" /> Gift card: “{order.giftMessage}”</p>}
        {photoCount > 0 && (
          <button type="button" className="abtn-light" disabled={runner.busy} onClick={() => void runner.run(() => actions.photos({ orderId: order.id }), (r) => downloadFiles(r.files))}>
            <Download size={15} /> Download all {photoCount} photo{photoCount === 1 ? "" : "s"}
          </button>
        )}
        {runner.error && <p role="alert" className="text-sm text-blush-deep">{runner.error}</p>}
      </div>
      <Lightbox photo={photo} onClose={() => setPhoto(null)} />
    </>
  );
}

/** One order item. `label` numbers it when the order has several, matching its photos' file names (`…_item2_…`). */
function ItemBlock({ item, label, onPhoto }: { item: StaffOrderItemDto; label: string | null; onPhoto: (p: StaffOrderPhotoDto) => void }) {
  const fields = Object.entries(item.personalisation);
  return (
    <div className="rounded-lg border p-4">
      <div className="flex gap-3 text-sm">
        <div className="flex-1">
          {label && <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-600">{label}</p>}
          <p className="font-medium">{item.productName}</p>
          <p className="text-xs text-neutral-600">{item.sizeLabel} ({item.sizeDims}){item.colourName ? ` · ${item.colourName}` : ""}{item.frameTypeName ? ` · ${item.frameTypeName}` : ""} · Qty {item.qty}</p>
        </div>
        <span className="tabular-nums">{formatLkr(item.unitPriceCents * item.qty)}</span>
      </div>
      {item.photos.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-neutral-600">Customer photos ({item.photos.length})</p>
          <div className="flex flex-wrap gap-2">
            {item.photos.map((p) => (
              <button key={p.uploadId} type="button" onClick={() => onPhoto(p)} title={p.fileName} aria-label={`Open customer photo ${p.slot}`}
                className="group relative grid h-24 w-20 place-items-center overflow-hidden rounded-md border bg-cream text-[10px] text-neutral-600">
                {p.thumbUrl ? <Image src={p.thumbUrl} alt="" fill sizes="80px" unoptimized className="object-cover" /> : <span>Not available</span>}
                <span className="absolute inset-x-0 bottom-0 bg-black/70 py-0.5 text-[10px] text-white" aria-hidden>#{p.slot}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {fields.length > 0 && (
        <dl className="mt-4 grid grid-cols-[72px_1fr] gap-x-3 gap-y-1.5 rounded-md bg-cream/70 p-3 text-sm">
          {fields.map(([key, value]) => <div key={key} className="contents"><dt className="text-neutral-600">{FIELD_LABELS[key] ?? key}</dt><dd className="break-words font-medium">“{value}”</dd></div>)}
        </dl>
      )}
      {item.instructions && <p className="mt-3 flex gap-2 rounded bg-amber-50 p-2 text-xs text-amber-800"><StickyNote size={14} className="shrink-0" />{item.instructions}</p>}
      {item.kind === "wall_art" && <p className="mt-3 text-xs text-neutral-600">Ready-made wall art: no personalisation.</p>}
    </div>
  );
}

/** WhatsApp with a message that fits the order: tracking once shipped, a reminder for unpaid bank transfers. */
function WhatsappButton({ order }: { order: StaffOrderDto }) {
  const action = staffWhatsappAction(order);
  return <a href={action.href} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-md bg-whatsapp/10 px-2.5 text-xs font-medium text-[#0B6B5F]"><MessageCircle size={13} /> {action.label}</a>;
}

/** Delivery details. Masked orders say so instead of showing contact links. */
export function ShipTo({ order }: { order: StaffOrderDto }) {
  const [copied, setCopied] = useState(false);
  const lines = [order.shipping.address, order.shipping.apartment, order.shipping.city, order.shipping.district, order.shipping.postalCode].filter((l): l is string => Boolean(l));
  const copy = () => void navigator.clipboard?.writeText([order.customer.name, ...lines, order.customer.phone].join("\n")).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); });
  return (
    <div className="h-fit rounded-lg border p-4 text-sm">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wider text-neutral-600">Ship to</p>
        {!order.personalDataMasked && <button type="button" onClick={copy} aria-label="Copy shipping address" className="flex min-h-10 items-center gap-1 rounded px-2 text-xs text-neutral-700 hover:bg-neutral-100">{copied ? <><Check size={12} />Copied</> : <><Copy size={12} />Copy</>}</button>}
      </div>
      <p className="font-medium">{order.customer.name}</p>
      <p className="mt-2 flex gap-2 text-neutral-700"><MapPin size={15} className="mt-0.5 shrink-0 text-neutral-500" aria-hidden /><span>{lines.map((l) => <span key={l} className="block">{l}</span>)}</span></p>
      {order.personalDataMasked ? (
        <p className="mt-3 flex gap-2 rounded bg-neutral-50 p-2 text-xs text-neutral-600"><EyeOff size={14} className="shrink-0" /> Contact details are hidden for this order. Ask the owner if you need them.</p>
      ) : (
        <>
          <p className="mt-2 flex items-center gap-2 text-neutral-700"><Phone size={15} className="text-neutral-500" aria-hidden /><a href={`tel:${order.customer.phone}`} className="inline-flex min-h-10 items-center hover:underline">{order.customer.phone}</a></p>
          <p className="mt-1 flex items-center gap-2 text-neutral-700"><Mail size={15} className="shrink-0 text-neutral-500" aria-hidden /><span className="break-all">{order.customer.email}</span></p>
          <WhatsappButton order={order} />
        </>
      )}
    </div>
  );
}
