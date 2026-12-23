import { TEXT_FIELDS, type ProductKind, type TextField } from "@/shared/catalog";
import type { UploadedPhoto } from "@/features/uploads";

export type CartLine = {
  key: string;
  productId: string;
  sizeId: string;
  colourId: string;
  slug: string;
  name: string;
  image: string;
  kind: ProductKind;
  sizeLabel: string;
  colourName: string;
  colourHex: string;
  /** The chosen frame type, or null when the product offers none (ADR 0034). */
  frameTypeId: string | null;
  frameTypeName: string | null;
  /** Integer cents (LKR) from the product page the server rendered; the server re-prices at checkout. */
  sizePriceCents: number;
  colourSurchargeCents: number;
  frameTypeCents: number;
  discountPct: number | null;
  qty: number;
  photoSlots: number;
  textFields: TextField[];
  photos: (UploadedPhoto | null)[]; // one entry per slot; null = not uploaded yet
  personalisation: Partial<Record<TextField, string>>;
  instructions?: string;
};

export const isTextField = (v: unknown): v is TextField => (TEXT_FIELDS as readonly unknown[]).includes(v);
