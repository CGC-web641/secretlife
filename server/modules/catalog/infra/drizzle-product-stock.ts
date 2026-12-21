import "server-only";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Tx } from "@/server/db/client";
import { products } from "@/server/db/schema";
import type { CheckoutStock } from "@/server/modules/checkout";

interface StockPieces {
  readonly productId: string;
  readonly qty: number;
}

function totals(pieces: readonly StockPieces[]): Map<string, number> {
  const sum = new Map<string, number>();
  for (const { productId, qty } of pieces) sum.set(productId, (sum.get(productId) ?? 0) + qty);
  return sum;
}

/**
 * Wall art quantities as orders change them (ADR 0033). Rows are locked in id order, so two
 * customers can't take the same last piece and two orders can't wait for each other. Also satisfies the
 * orders module's `ProductStock` port (checked where the container wires it; an import would be circular).
 */
export class DrizzleProductStock implements CheckoutStock {
  async takeUpTo(tx: Tx, wanted: readonly StockPieces[]): Promise<ReadonlyMap<string, number>> {
    const taken = new Map<string, number>();
    for (const [id, { stock, qty }] of await this.lock(tx, totals(wanted))) {
      const n = Math.min(stock, qty);
      if (n > 0) await tx.update(products).set({ stockQuantity: stock - n }).where(eq(products.id, id));
      taken.set(id, n);
    }
    return taken;
  }

  async putBack(tx: Tx, pieces: readonly StockPieces[]): Promise<void> {
    for (const [id, { qty }] of await this.lock(tx, totals(pieces))) {
      await tx.update(products).set({ stockQuantity: sql`${products.stockQuantity} + ${qty}` }).where(eq(products.id, id));
    }
  }

  /** Locks the counted products (those with a quantity) and pairs each with the pieces asked for. */
  private async lock(tx: Tx, asked: ReadonlyMap<string, number>): Promise<Map<string, { readonly stock: number; readonly qty: number }>> {
    if (asked.size === 0) return new Map();
    const rows = await tx.select({ id: products.id, stock: products.stockQuantity }).from(products)
      .where(and(inArray(products.id, [...asked.keys()]), isNotNull(products.stockQuantity))).orderBy(asc(products.id)).for("update");
    return new Map(rows.map((row) => [row.id, { stock: row.stock ?? 0, qty: asked.get(row.id) ?? 0 }]));
  }
}
