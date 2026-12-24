import "server-only";
import { ValidationError } from "@/server/lib/errors";
import type { CheckoutItemData } from "@/shared/schemas/checkout";
import type { QuoteDto } from "@/shared/schemas/pricing";
import type { CheckoutCatalog, NewOrderItemRecord } from "../ports";
import { lineProblems, reusedPhotos } from "./line-rules";

type Snapshot = Awaited<ReturnType<CheckoutCatalog["snapshot"]>>;

const SUMMARY_MAX = 120;

/** "12.00" → "12". */
const inches = (value: string): string => String(Number(value));

/**
 * Turns the validated cart, the server quote and the catalogue snapshot into order item rows.
 * Prices come only from the quote; names, sizes, colours and frame types are copied so later catalogue edits
 * never rewrite the order.
 * @throws ValidationError when a line breaks its product's photo or text rules, or a photo is reused.
 */
export function buildOrderItems(
  items: readonly CheckoutItemData[],
  quote: QuoteDto,
  snapshot: Snapshot,
  newId: () => string,
): NewOrderItemRecord[] {
  const errors: Record<string, readonly string[]> = { ...reusedPhotos(items) };
  const built = items.flatMap((item, i): NewOrderItemRecord[] => {
    const product = snapshot.products.find((p) => p.id === item.productId);
    const size = snapshot.sizes.find((s) => s.id === item.sizeId);
    const colour = snapshot.colours.find((c) => c.id === item.colourId);
    const frameType = item.frameTypeId === null ? null : snapshot.frameTypes.find((f) => f.id === item.frameTypeId);
    const line = quote.lines[i];
    // The quote already refused unknown or inactive options, so these are present.
    if (!product || !size || !colour || frameType === undefined || !line) throw new ValidationError("Some items in your cart have changed. Please review them.");
    Object.assign(errors, lineProblems(item, product, `items.${i}`));
    return [{
      id: newId(),
      productId: product.id,
      productName: product.name,
      productSlug: product.slug,
      kind: product.kind,
      sizeLabel: size.label,
      sizeDims: `${inches(size.widthIn)} × ${inches(size.heightIn)} in`,
      colourName: colour.name,
      colourHex: colour.hex,
      frameTypeName: frameType?.name ?? null,
      unitPriceCents: line.unitPriceCents,
      qty: item.qty,
      stockTaken: null,
      personalisation: item.personalisation,
      instructions: item.instructions,
      photos: item.photoUploadIds.map((uploadId) => ({ id: newId(), uploadId })),
    }];
  });
  if (Object.keys(errors).length > 0) throw new ValidationError("Some items need your attention.", errors);
  return built;
}

/**
 * Order totals from the quote. The engine's subtotal already has discounts inside; the order
 * stores the pre-discount subtotal and the discount, so `total = subtotal + add-ons + shipping − discount`.
 */
export function orderTotals(quote: QuoteDto): { subtotalCents: number; addonsCents: number; shippingCents: number; discountCents: number; totalCents: number } {
  return {
    subtotalCents: quote.subtotalCents + quote.discountCents,
    addonsCents: quote.addOnsCents,
    shippingCents: quote.shippingCents,
    discountCents: quote.discountCents,
    totalCents: quote.totalCents,
  };
}

/** "Classic Photo Frame × 2, Botanical Print", cut to fit a payment page. */
export function itemsSummary(items: readonly { readonly productName: string; readonly qty: number }[]): string {
  const text = items.map((item) => (item.qty > 1 ? `${item.productName} × ${item.qty}` : item.productName)).join(", ");
  return text.length <= SUMMARY_MAX ? text : `${text.slice(0, SUMMARY_MAX - 1)}…`;
}
