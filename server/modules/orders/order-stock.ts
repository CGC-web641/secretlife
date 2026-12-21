import "server-only";
import type { DbOrTx, Tx } from "@/server/db/client";

/** A number of pieces of one product. */
export interface StockPieces {
  readonly productId: string;
  readonly qty: number;
}

/** Product quantities. Implemented by the catalog module, which owns them. */
export interface ProductStock {
  /**
   * Takes the pieces, or as many as are left. Answers the pieces taken per product; a product that
   * isn't counted (no quantity) is left out.
   */
  takeUpTo(tx: Tx, wanted: readonly StockPieces[]): Promise<ReadonlyMap<string, number>>;
  /** Returns pieces to products that are still counted. */
  putBack(tx: Tx, pieces: readonly StockPieces[]): Promise<void>;
}

export interface StockLine {
  readonly itemId: string;
  readonly productId: string;
  readonly qty: number;
  readonly stockTaken: number;
}

/** `order_items.stock_taken`: null = not counted, 0 = returned, n = pieces this line holds. */
export interface OrderStockRepository {
  /** Lines holding pieces (`held`) or that gave them back (`returned`), locked for the transaction. */
  lines(tx: Tx, orderId: string, state: "held" | "returned"): Promise<StockLine[]>;
  setTaken(tx: Tx, itemId: string, pieces: number | null): Promise<void>;
  /** Unpaid orders past `expires_at` whose payment failed, was cancelled or expired and that still hold pieces. */
  lapsed(db: DbOrTx, now: Date, limit: number): Promise<{ readonly id: string; readonly number: string }[]>;
  /** Locks the order if it is still lapsed; false when it was paid or retried meanwhile. */
  lockLapsed(tx: Tx, orderId: string, now: Date): Promise<boolean>;
}

/**
 * The wall art pieces an order holds (ADR 0033). Checkout takes them when the order is placed; they go
 * back when it is cancelled or its payment time runs out, and are taken again if it is paid after all.
 * Each step locks the lines it changes, so a repeat does nothing.
 */
export class OrderStock {
  constructor(private readonly d: { readonly lines: OrderStockRepository; readonly products: ProductStock }) {}

  /** Puts back everything the order holds. */
  async release(tx: Tx, orderId: string): Promise<void> {
    const held = await this.d.lines.lines(tx, orderId, "held");
    await this.d.products.putBack(tx, held.map((line) => ({ productId: line.productId, qty: line.stockTaken })));
    for (const line of held) await this.d.lines.setTaken(tx, line.itemId, 0);
  }

  /** Takes returned pieces again. False when some are gone; the order then holds what was left. */
  async retake(tx: Tx, orderId: string): Promise<boolean> {
    const returned = await this.d.lines.lines(tx, orderId, "returned");
    const left = new Map(await this.d.products.takeUpTo(tx, returned));
    let complete = true;
    for (const line of returned) {
      const available = left.get(line.productId);
      if (available === undefined) {
        await this.d.lines.setTaken(tx, line.itemId, null); // the owner stopped counting this product
        continue;
      }
      const pieces = Math.min(available, line.qty);
      left.set(line.productId, available - pieces);
      complete &&= pieces === line.qty;
      await this.d.lines.setTaken(tx, line.itemId, pieces);
    }
    return complete;
  }

  /** Orders the expiry job should free (see `releaseLapsed`). */
  lapsed(db: DbOrTx, now: Date, limit: number): Promise<{ readonly id: string; readonly number: string }[]> {
    return this.d.lines.lapsed(db, now, limit);
  }

  /** Puts back a lapsed order's pieces, unless it was paid or retried since it was listed. */
  async releaseLapsed(tx: Tx, orderId: string, now: Date): Promise<boolean> {
    if (!(await this.d.lines.lockLapsed(tx, orderId, now))) return false;
    await this.release(tx, orderId);
    return true;
  }
}
