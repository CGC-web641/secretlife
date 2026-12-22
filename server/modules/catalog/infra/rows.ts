import "server-only";
import type { categories, products } from "@/server/db/schema";
import type { CategoryRecord, ProductRecord } from "../ports";

export function toCategoryRecord(r: typeof categories.$inferSelect): CategoryRecord {
  return {
    id: r.id, slug: r.slug, name: r.name, type: r.type, description: r.description, intro: r.intro, outro: r.outro,
    seoTitle: r.seoTitle, seoDescription: r.seoDescription, imageKey: r.imageKey, visible: r.visible, featured: r.featured, sort: r.sort,
  };
}

export function toProductRecord(r: typeof products.$inferSelect): ProductRecord {
  return {
    id: r.id, slug: r.slug, name: r.name, kind: r.kind, status: r.status, description: r.description, included: r.included,
    photoSlots: r.photoSlots, textFields: r.textFields, isNew: r.isNew, discountPct: r.discountPct, discountEndsAt: r.discountEndsAt,
    stockQuantity: r.stockQuantity, soldOut: r.soldOut,
    seoTitle: r.seoTitle, seoDescription: r.seoDescription, sort: r.sort, createdAt: r.createdAt, updatedAt: r.updatedAt,
  };
}
