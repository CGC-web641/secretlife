"use client";
import { createContext, useContext, useMemo, useState, useSyncExternalStore } from "react";
import { previewLine, previewSubtotalCents } from "@/shared/pricing-display";
import type { CartLine } from "../cart-line";
import type { CartState } from "../cart-storage";
import { createCartStore } from "../cart-store";
import { createPhotoSync } from "../photo-sync";

type Ctx = {
  lines: CartLine[]; count: number; subtotal: number; open: boolean;
  /** False while the server's HTML is being hydrated: the saved cart isn't known yet. */
  ready: boolean;
  /** Idempotency key for ordering exactly these lines. */
  orderKey: string;
  setOpen: (v: boolean) => void;
  add: (l: Omit<CartLine, "key">) => void;
  update: (key: string, patch: Partial<CartLine>) => void;
  remove: (key: string) => void;
  clear: () => void;
  replaceAll: (l: CartLine[]) => void;
};
const CartCtx = createContext<Ctx | null>(null);

const SERVER_CART: CartState = { lines: [], orderKey: "" };
/** Several items can be added in the same millisecond (one line per item), so keys also count. */
let added = 0;

/** The cart, kept in this browser for 7 days after its last change (ADR 0026). */
export function CartProvider({ children }: { children: React.ReactNode }) {
  const [store] = useState(() => createCartStore(createPhotoSync()));
  const { lines, orderKey } = useSyncExternalStore(store.subscribe, store.get, () => SERVER_CART);
  const ready = orderKey !== "";
  const [open, setOpen] = useState(false);
  // Stable functions, so effects may depend on them.
  const actions = useMemo(() => ({
    add: (l: Omit<CartLine, "key">) => { store.setLines((p) => [...p, { ...l, key: `${l.slug}-${Date.now()}-${(added += 1)}` }]); setOpen(true); },
    update: (key: string, patch: Partial<CartLine>) => store.setLines((p) => p.map((l) => (l.key === key ? { ...l, ...patch } : l))),
    remove: (key: string) => store.setLines((p) => p.filter((l) => l.key !== key)),
    replaceAll: (l: CartLine[]) => store.setLines(() => l),
    clear: store.clear,
  }), [store]);
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const subtotal = previewSubtotalCents(lines);
  return <CartCtx.Provider value={{ lines, orderKey, ready, count, subtotal, open, setOpen, ...actions }}>{children}</CartCtx.Provider>;
}

export const useCart = () => {
  const c = useContext(CartCtx);
  if (!c) throw new Error("useCart must be used inside CartProvider");
  return c;
};

/** A line's display unit price and total (the pricing engine's mirror). */
export const linePrice = (l: CartLine) => previewLine(l);

export const missingPhotos = (l: CartLine) => l.photos.filter((p) => !p).length;
