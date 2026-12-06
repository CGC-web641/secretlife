"use client";
import { createContext, useContext, useState } from "react";

export type CartLine = { slug: string; name: string; price: number; size: string; qty: number; image: string };
type Ctx = {
  lines: CartLine[]; count: number; subtotal: number; open: boolean;
  setOpen: (v: boolean) => void; add: (l: CartLine) => void; update: (i: number, qty: number) => void; remove: (i: number) => void;
};
const CartCtx = createContext<Ctx | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [open, setOpen] = useState(false);
  const add = (l: CartLine) => {
    setLines((prev) => {
      const i = prev.findIndex((p) => p.slug === l.slug && p.size === l.size);
      if (i >= 0) return prev.map((p, j) => (j === i ? { ...p, qty: p.qty + l.qty } : p));
      return [...prev, l];
    });
    setOpen(true);
  };
  const update = (i: number, qty: number) => setLines((p) => p.map((l, j) => (j === i ? { ...l, qty: Math.max(1, qty) } : l)));
  const remove = (i: number) => setLines((p) => p.filter((_, j) => j !== i));
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const subtotal = lines.reduce((a, l) => a + l.qty * l.price, 0);
  return <CartCtx.Provider value={{ lines, count, subtotal, open, setOpen, add, update, remove }}>{children}</CartCtx.Provider>;
}

export const useCart = () => {
  const c = useContext(CartCtx);
  if (!c) throw new Error("useCart must be used inside CartProvider");
  return c;
};
