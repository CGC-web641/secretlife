"use client";
import { createContext, useContext, useState } from "react";
import type { ProductKind, TextField } from "@/shared/catalog";
import type { UploadedPhoto } from "@/features/uploads";

export type CartLine = {
  key: string;
  slug: string;
  name: string;
  image: string;
  kind: ProductKind;
  sizeLabel: string;
  colourName: string;
  colourHex: string;
  /** Integer cents (LKR), from the product page the server rendered. */
  unitPriceCents: number;
  qty: number;
  photoSlots: number;
  textFields: TextField[];
  photos: (UploadedPhoto | null)[]; // one entry per slot; null = not uploaded yet
  personalisation: Partial<Record<TextField, string>>;
  instructions?: string;
};

type Ctx = {
  lines: CartLine[]; count: number; subtotal: number; open: boolean;
  setOpen: (v: boolean) => void;
  add: (l: Omit<CartLine, "key">) => void;
  update: (key: string, patch: Partial<CartLine>) => void;
  remove: (key: string) => void;
  clear: () => void;
  replaceAll: (l: CartLine[]) => void;
};
const CartCtx = createContext<Ctx | null>(null);

/** In-memory cart. Uploaded photos are object URLs for preview only —
 *  in production upload them to storage (S3 / Cloudinary / Supabase) and keep the returned URLs. */
export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [open, setOpen] = useState(false);
  const add = (l: Omit<CartLine, "key">) => { setLines((p) => [...p, { ...l, key: `${l.slug}-${Date.now()}` }]); setOpen(true); };
  const update = (key: string, patch: Partial<CartLine>) => setLines((p) => p.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => setLines((p) => p.filter((l) => l.key !== key));
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const subtotal = lines.reduce((a, l) => a + l.qty * l.unitPriceCents, 0);
  return (
    <CartCtx.Provider value={{ lines, count, subtotal, open, setOpen, add, update, remove, clear: () => setLines([]), replaceAll: setLines }}>
      {children}
    </CartCtx.Provider>
  );
}

export const useCart = () => {
  const c = useContext(CartCtx);
  if (!c) throw new Error("useCart must be used inside CartProvider");
  return c;
};

export const missingPhotos = (l: CartLine) => l.photos.filter((p) => !p).length;
