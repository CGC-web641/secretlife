"use client";
import Image from "next/image";
import { Minus, Plus, X } from "lucide-react";
import { useCart } from "./CartProvider";
import { formatRs } from "@/lib/data";

const FREE_SHIPPING = 12000;

export function CartDrawer() {
  const { open, setOpen, lines, update, remove, subtotal } = useCart();
  const remaining = Math.max(0, FREE_SHIPPING - subtotal);
  return (
    <div className={`fixed inset-0 z-50 ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
      <div onClick={() => setOpen(false)} className={`absolute inset-0 bg-black/40 transition-opacity ${open ? "opacity-100" : "opacity-0"}`} />
      <aside role="dialog" aria-label="Cart" className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-white transition-transform duration-300 ${open ? "translate-x-0" : "translate-x-full"}`}>
        <div className="flex items-center justify-between border-b px-8 py-6">
          <h2 className="h-display text-lg">Cart</h2>
          <button onClick={() => setOpen(false)} aria-label="Close cart"><X size={22} strokeWidth={1.5} /></button>
        </div>
        <div className="px-8 pt-5">
          <p className="text-xs text-neutral-600">{remaining > 0 ? <>You are <b>{formatRs(remaining)}</b> away from free delivery</> : "You've unlocked free delivery 🎉"}</p>
          <div className="mt-2 h-1 bg-neutral-100"><div className="h-full bg-blush transition-all" style={{ width: `${Math.min(100, (subtotal / FREE_SHIPPING) * 100)}%` }} /></div>
        </div>
        <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
          {lines.length === 0 && <p className="text-sm text-neutral-500 text-center mt-16">Your cart is empty.</p>}
          {lines.map((l, i) => (
            <div key={l.slug + l.size} className="flex gap-5">
              <div className="relative h-32 w-24 shrink-0 bg-cream"><Image src={l.image} alt={l.name} fill sizes="96px" className="object-cover" /></div>
              <div className="flex-1">
                <p className="text-xs uppercase tracking-[0.18em]">{l.name}</p>
                <p className="mt-1 text-sm text-neutral-600">{formatRs(l.price)}</p>
                <p className="mt-1 text-[11px] uppercase tracking-[0.15em] text-neutral-500">{l.size}</p>
                <div className="mt-3 flex items-center gap-4">
                  <div className="flex items-center border">
                    <button className="p-2" onClick={() => update(i, l.qty - 1)} aria-label="Decrease"><Minus size={14} /></button>
                    <span className="w-8 text-center text-sm">{l.qty}</span>
                    <button className="p-2" onClick={() => update(i, l.qty + 1)} aria-label="Increase"><Plus size={14} /></button>
                  </div>
                  <button onClick={() => remove(i)} className="text-xs link-underline">Remove</button>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="border-t px-8 py-6">
          <p className="mb-4 text-xs text-neutral-500">Taxes and shipping calculated at checkout</p>
          <button disabled={!lines.length} className="btn-primary w-full">Checkout · {formatRs(subtotal)}</button>
        </div>
      </aside>
    </div>
  );
}
