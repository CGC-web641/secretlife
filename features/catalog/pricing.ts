import type { ProductCardDto } from "@/shared/catalog";

/** A card's "From" price before and after its live discount (integer cents, priced by the server's engine). */
export function cardPrice(p: ProductCardDto): { readonly base: number; readonly price: number } {
  return { base: p.fromPriceCents, price: p.fromSaleCents };
}
