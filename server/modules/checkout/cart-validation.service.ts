import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import { ValidationError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { ValidateCartInput, type CartProblem, type CartValidationDto } from "@/shared/schemas/checkout";
import type { CheckoutCatalog, CheckoutProductRecord, CheckoutQuotes } from "./ports";

export interface CartValidationDeps {
  readonly db: DbOrTx;
  readonly guard: { requireCustomer(rc: RequestContext): { readonly id: string } };
  readonly quotes: CheckoutQuotes;
  readonly catalog: CheckoutCatalog;
}

type Line = ReturnType<typeof ValidateCartInput.parse>["items"][number];
const OPTION_FIELDS = ["productId", "sizeId", "colourId", "frameTypeId"] as const;

/** Lines of the same product share its stock: `earlier` is what the lines above already ask for. */
function stockProblems(qty: number, earlier: number, product: CheckoutProductRecord | undefined): CartProblem[] {
  if (!product) return [];
  if (product.soldOut) return [{ type: "sold_out" }];
  if (product.stockQuantity === null) return [];
  const available = Math.max(0, product.stockQuantity - earlier);
  return qty > available ? [{ type: "not_enough_stock", available }] : [];
}

/** Step 1 of checkout: warns about cart problems before the customer fills in delivery details. */
export class CartValidationService {
  constructor(private readonly d: CartValidationDeps) {}

  /**
   * Checks each line: product, size, colour and frame type still on sale and in stock, every photo slot filled, and the unit
   * price unchanged since the item was added (`{ oldUnit, newUnit }`). Reads only; nothing is charged.
   * Signed-in customers (flood control is the edge limiter's `api` budget).
   * @throws UnauthorizedError, ValidationError (malformed input), RateLimitedError.
   */
  async validateCart(rc: RequestContext, raw: unknown): Promise<CartValidationDto> {
    this.d.guard.requireCustomer(rc);
    const { items } = parseInput(ValidateCartInput, raw);
    const { products } = await this.d.catalog.snapshot(this.d.db, { productIds: items.map((i) => i.productId), sizeIds: [], colourIds: [], frameTypeIds: [] });
    const lines = await Promise.all(
      items.map(async (item, index) => {
        const product = products.find((p) => p.id === item.productId);
        const slots = product?.kind === "personalised" ? product.photoSlots : 0;
        const filled = item.photoUploadIds.filter((photo) => photo !== null).length;
        const missing: CartProblem[] = product && filled < slots ? [{ type: "missing_photos", missing: slots - filled }] : [];
        const earlier = items.slice(0, index).reduce((sum, other) => (other.productId === item.productId ? sum + other.qty : sum), 0);
        return { index, problems: [...stockProblems(item.qty, earlier, product), ...(await this.priceProblems(item)), ...missing] };
      }),
    );
    return { ok: lines.every((line) => line.problems.length === 0), lines };
  }

  private async priceProblems(item: Line): Promise<CartProblem[]> {
    const { productId, sizeId, colourId, frameTypeId, qty } = item;
    try {
      const quote = await this.d.quotes.quote({ items: [{ productId, sizeId, colourId, frameTypeId, qty }], addOnCodes: [] });
      const newUnit = quote.lines[0]?.unitPriceCents ?? item.shownUnitCents;
      return newUnit === item.shownUnitCents ? [] : [{ type: "price_changed", oldUnit: item.shownUnitCents, newUnit }];
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      return OPTION_FIELDS.flatMap((field): CartProblem[] => {
        const message = error.fieldErrors?.[`items.0.${field}`]?.[0];
        return message ? [{ type: "unavailable", field, message }] : [];
      });
    }
  }
}
