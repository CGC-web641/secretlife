import "server-only";
import { ValidationError } from "@/server/lib/errors";
import type { NewOrderItemRecord } from "../ports";

/** What to tell a customer who wants more pieces than are left. */
const stockMessage = (name: string, left: number): string =>
  left > 0 ? `Only ${left} of ${name} left. Lower the quantity to continue.` : `There are no more of ${name} left. Remove it from your cart to continue.`;

/**
 * Splits the pieces taken off the shelf over the order's lines (`stockTaken`). Lines of the same
 * product share its stock. Products missing from `taken` aren't counted and stay null.
 * @throws ValidationError (`items.N.qty`) when a line can't be filled; the caller's transaction rolls back.
 */
export function withStockTaken(items: readonly NewOrderItemRecord[], taken: ReadonlyMap<string, number>): NewOrderItemRecord[] {
  const left = new Map(taken);
  const errors: Record<string, readonly string[]> = {};
  const lines = items.map((item, i) => {
    const available = left.get(item.productId);
    if (available === undefined) return item;
    if (available < item.qty) errors[`items.${i}.qty`] = [stockMessage(item.productName, available)];
    left.set(item.productId, Math.max(0, available - item.qty));
    return { ...item, stockTaken: item.qty };
  });
  if (Object.keys(errors).length > 0) throw new ValidationError("Some items need your attention.", errors);
  return lines;
}
