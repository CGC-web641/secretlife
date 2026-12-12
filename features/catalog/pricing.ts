import { salePriceCents, type ProductCardDto } from "@/shared/catalog";

/** A card's "From" price before and after its live discount (integer cents, from the server). */
export function cardPrice(p: ProductCardDto): { readonly base: number; readonly price: number } {
  return { base: p.fromPriceCents, price: salePriceCents(p.fromPriceCents, p.discountPct) };
}
