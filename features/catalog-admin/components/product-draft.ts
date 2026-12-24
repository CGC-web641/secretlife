import type { AdminProductDto, ProductKind, TextField } from "@/shared/catalog";
import type { SaveProductInput } from "@/shared/schemas/catalog";
import { toCents, toRupees } from "./save-status";
import { orNull, slugify } from "./seo-fields";

/** The product form's editable state (prices in rupees as typed; converted to cents on save). */
export type ProductDraft = {
  id: string | null; savedSlug: string; live: boolean;
  name: string; slug: string; kind: ProductKind; description: string; included: string;
  photoSlots: number; textFields: TextField[]; isNew: boolean; discountPct: number | null; discountEnds: string;
  /** As typed; empty = no quantity. Wall art only, like `soldOut`. */
  stockQuantity: string; soldOut: boolean;
  /** The quantity when the form was opened: orders may change it while the owner edits. */
  stockQuantityWas: number | null;
  seoTitle: string; seoDescription: string; status: "active" | "draft";
  categoryIds: string[]; sizes: { sizeId: string; price: number }[]; colourIds: string[]; frameTypeIds: string[];
  images: { uploadId: string; url: string; alt: string }[];
};

/** Offers end at the close of the chosen day, Sri Lanka time. */
const endOfDayColombo = (date: string): string | null => (date ? `${date}T23:59:59+05:30` : null);

export const blankDraft = (): ProductDraft => ({
  id: null, savedSlug: "", live: false, name: "", slug: "", kind: "personalised", description: "", included: "",
  photoSlots: 1, textFields: [], isNew: true, discountPct: null, discountEnds: "", stockQuantity: "", soldOut: false, stockQuantityWas: null, seoTitle: "", seoDescription: "", status: "draft",
  categoryIds: [], sizes: [], colourIds: [], frameTypeIds: [], images: [],
});

export const draftOf = (p: AdminProductDto): ProductDraft => ({
  id: p.id, savedSlug: p.slug, live: p.status === "active", name: p.name, slug: p.slug, kind: p.kind, description: p.description,
  included: p.included.join("\n"), photoSlots: p.photoSlots, textFields: [...p.textFields], isNew: p.isNew, discountPct: p.discountPct,
  discountEnds: p.discountEndsAt?.slice(0, 10) ?? "", stockQuantity: p.stockQuantity?.toString() ?? "", soldOut: p.soldOut, stockQuantityWas: p.stockQuantity, seoTitle: p.seoTitle ?? "", seoDescription: p.seoDescription ?? "",
  status: p.status === "active" ? "active" : "draft", categoryIds: [...p.categoryIds],
  sizes: p.sizes.map((s) => ({ sizeId: s.sizeId, price: toRupees(s.priceCents) })), colourIds: [...p.colourIds], frameTypeIds: [...p.frameTypeIds], images: p.images.map((i) => ({ ...i })),
});

export const saveInputOf = (d: ProductDraft): SaveProductInput => ({
  id: d.id,
  details: {
    name: d.name, slug: d.slug || slugify(d.name), kind: d.kind, description: d.description, included: d.included.split("\n"),
    photoSlots: d.kind === "wall_art" ? 0 : d.photoSlots, textFields: d.kind === "wall_art" ? [] : d.textFields, isNew: d.isNew,
    discountPct: d.discountPct, discountEndsAt: d.discountPct === null ? null : endOfDayColombo(d.discountEnds),
    ...(d.kind === "wall_art" ? { stockQuantity: d.stockQuantity.trim() === "" ? null : Number(d.stockQuantity), soldOut: d.soldOut } : {}),
    seoTitle: orNull(d.seoTitle), seoDescription: orNull(d.seoDescription),
  },
  categoryIds: d.categoryIds, sizes: d.sizes.map((s) => ({ sizeId: s.sizeId, priceCents: toCents(s.price) })), colourIds: d.colourIds, frameTypeIds: d.frameTypeIds,
  images: d.images.map((i) => ({ uploadId: i.uploadId, alt: i.alt })), status: d.status,
  ...(d.id && d.kind === "wall_art" ? { stockQuantityWas: d.stockQuantityWas } : {}),
});
