// Catalogue helpers for the UI. The mock data itself lives in shared/mock-data/catalog.ts
// so the dev seed can use the same source.
import { categories, frameColours, frameSizes, products, type Product } from "@/shared/mock-data/catalog";

export * from "@/shared/mock-data/catalog";

export const sizeById = (id: string) => frameSizes.find((s) => s.id === id);
export const colourById = (id: string) => frameColours.find((c) => c.id === id);
export const getProduct = (slug: string) => products.find((p) => p.slug === slug && p.status === "active");
export const getCategory = (slug: string) => categories.find((c) => c.slug === slug && c.visible);
export const activeProducts = () => products.filter((p) => p.status === "active");
export const fromPrice = (p: Product) => Math.min(...p.sizePrices.map((s) => s.price));
export const salePrice = (price: number, p: Product) => (p.discountPct ? Math.round(price * (1 - p.discountPct / 100)) : price);
export const newArrivals = () => activeProducts().filter((p) => p.isNew).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const specialOffers = () => activeProducts().filter((p) => p.discountPct);
export const relatedProducts = (p: Product, n = 4) => {
  const same = activeProducts().filter((x) => x.id !== p.id && x.categoryIds.some((c) => p.categoryIds.includes(c)));
  const others = activeProducts().filter((x) => x.id !== p.id && !same.includes(x));
  return [...same, ...others].slice(0, n);
};
