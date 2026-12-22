import "server-only";

/**
 * Whether customers see "Sold out" and can't order (ADR 0033): the owner said so, or every counted
 * piece is gone. A product without a quantity isn't counted, so only the owner's label applies.
 */
export const isSoldOut = (product: { readonly soldOut: boolean; readonly stockQuantity: number | null }): boolean =>
  product.soldOut || product.stockQuantity === 0;
