"use client";
import Image from "next/image";
import Link from "next/link";
import { AlertCircle, Minus, Plus, X } from "lucide-react";
import { linePrice, missingPhotos, useCart } from "./CartProvider";
import { useDismiss } from "@/components/ui/useDismiss";
import { formatLkr } from "@/shared/format";
import type { DeliverySettingsDto } from "@/shared/catalog";
import { freeDeliveryRemainingCents, MAX_QTY } from "@/shared/pricing-display";

/** `delivery`: live settings from the store options service (the storefront layout passes them). */
export function CartDrawer({ delivery }: { delivery: DeliverySettingsDto }) {
  const { open, setOpen, lines, update, remove, subtotal } = useCart();
  const panel = useDismiss<HTMLElement>(open, () => setOpen(false));
  const threshold = delivery.freeThresholdCents;
  const remaining = freeDeliveryRemainingCents(subtotal, threshold);
  const empty = lines.length === 0;

  return (
    // `inert` keeps the closed drawer's links and buttons out of the tab order and away from screen readers.
    <div className={`fixed inset-0 z-50 ${open ? "" : "pointer-events-none"}`} inert={!open}>
      <div onClick={() => setOpen(false)} className={`absolute inset-0 bg-black/40 transition-opacity ${open ? "opacity-100" : "opacity-0"}`} />
      <aside ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="cart-title"
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-paper outline-none transition-transform duration-300 ${open ? "translate-x-0" : "translate-x-full"}`}>
        <div className="flex items-center justify-between border-b px-6 py-5 sm:px-8">
          <h2 id="cart-title" className="h-display text-[28px]">Cart</h2>
          <button onClick={() => setOpen(false)} aria-label="Close cart" className="-mr-2 grid h-10 w-10 place-items-center"><X size={22} strokeWidth={1.5} /></button>
        </div>
        <div className="px-6 pt-5 sm:px-8">
          <p className="text-xs text-stone">{remaining > 0 ? <>You are <b>{formatLkr(remaining)}</b> away from free delivery</> : "You've unlocked free delivery"}</p>
          <div className="mt-2 h-1 bg-line" role="progressbar" aria-label="Progress towards free delivery" aria-valuemin={0} aria-valuemax={threshold} aria-valuenow={Math.min(subtotal, threshold)}>
            <div className="h-full bg-burgundy transition-all" style={{ width: `${threshold > 0 ? Math.min(100, (subtotal / threshold) * 100) : 100}%` }} />
          </div>
        </div>
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6 sm:px-8">
          {empty && <p className="mt-16 text-center text-sm text-stone">Your cart is empty.</p>}
          {lines.map((l) => {
            const missing = missingPhotos(l);
            return (
              <div key={l.key} className="flex gap-4 sm:gap-5">
                <div className="relative h-32 w-24 shrink-0 bg-paper"><Image src={l.image} alt="" fill sizes="96px" className="object-cover" /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-[0.18em]">{l.name}</p>
                  <p className="mt-1 text-sm text-stone">{formatLkr(linePrice(l).unitPriceCents)}</p>
                  <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-stone">{l.sizeLabel} · {l.colourName}{l.frameTypeName ? ` · ${l.frameTypeName}` : ""}</p>
                  {l.photoSlots > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {l.photos.map((ph, i) => ph
                        ? <span key={i} className="relative h-8 w-8 overflow-hidden border"><Image src={ph.url} alt={`Photo ${i + 1}`} fill sizes="32px" className="object-cover" unoptimized /></span>
                        : <span key={i} className="h-8 w-8 border border-dashed border-stone" aria-label={`Photo ${i + 1} missing`} role="img" />)}
                      {missing > 0 && <span className="ml-1 flex items-center gap-1 text-[11px] text-burgundy"><AlertCircle size={12} /> Add at checkout</span>}
                    </div>
                  )}
                  <div className="mt-3 flex items-center gap-4">
                    <div className="flex items-center border">
                      <button className="grid h-10 w-10 place-items-center" onClick={() => update(l.key, { qty: Math.max(1, l.qty - 1) })} aria-label={`Decrease quantity of ${l.name}`}><Minus size={14} /></button>
                      <span className="w-8 text-center text-sm" aria-live="polite">{l.qty}</span>
                      <button className="grid h-10 w-10 place-items-center" onClick={() => update(l.key, { qty: Math.min(MAX_QTY, l.qty + 1) })} disabled={l.qty >= MAX_QTY} aria-label={`Increase quantity of ${l.name}`}><Plus size={14} /></button>
                    </div>
                    <button onClick={() => remove(l.key)} className="py-2 text-xs link-underline" aria-label={`Remove ${l.name}`}>Remove</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="border-t px-6 py-6 sm:px-8">
          <p className="mb-4 text-xs text-stone">You can add or change photos at checkout. Shipping is calculated there too.</p>
          {empty
            ? <span aria-disabled="true" className="btn-primary w-full cursor-not-allowed opacity-40">Checkout</span>
            : <Link href="/checkout" onClick={() => setOpen(false)} className="btn-primary w-full">Checkout · {formatLkr(subtotal)}</Link>}
        </div>
      </aside>
    </div>
  );
}
