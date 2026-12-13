import "server-only";
import { enforceRateLimit, type RateLimiter } from "@/server/adapters/rate-limit/types";
import type { DbOrTx } from "@/server/db/client";
import type { RequestContext } from "@/server/domain/request-context";
import { ValidationError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { ValidateCartInput, type CartProblem, type CartValidationDto } from "@/shared/schemas/checkout";
import type { CheckoutCatalog, CheckoutQuotes } from "./ports";

export const VALIDATE_CART_RATE_LIMIT = { limit: 30, windowSeconds: 60 } as const;

export interface CartValidationDeps {
  readonly db: DbOrTx;
  readonly rateLimiter: RateLimiter;
  readonly guard: { requireCustomer(rc: RequestContext): { readonly id: string } };
  readonly quotes: CheckoutQuotes;
  readonly catalog: CheckoutCatalog;
}

type Line = ReturnType<typeof ValidateCartInput.parse>["items"][number];
const OPTION_FIELDS = ["productId", "sizeId", "colourId"] as const;

/** Step 1 of checkout: warns about cart problems before the customer fills in delivery details. */
export class CartValidationService {
  constructor(private readonly d: CartValidationDeps) {}

  /**
   * Checks each line: product, size and colour still on sale, every photo slot filled, and the unit
   * price unchanged since the item was added (`{ oldUnit, newUnit }`). Reads only; nothing is charged.
   * Signed-in customers; 30 a minute.
   * @throws UnauthorizedError, ValidationError (malformed input), RateLimitedError.
   */
  async validateCart(rc: RequestContext, raw: unknown): Promise<CartValidationDto> {
    const { id } = this.d.guard.requireCustomer(rc);
    await enforceRateLimit(this.d.rateLimiter, `validate-cart:customer:${id}`, VALIDATE_CART_RATE_LIMIT);
    const { items } = parseInput(ValidateCartInput, raw);
    const { products } = await this.d.catalog.snapshot(this.d.db, { productIds: items.map((i) => i.productId), sizeIds: [], colourIds: [] });
    const lines = await Promise.all(
      items.map(async (item, index) => {
        const product = products.find((p) => p.id === item.productId);
        const slots = product?.kind === "personalised" ? product.photoSlots : 0;
        const filled = item.photoUploadIds.filter((photo) => photo !== null).length;
        const missing: CartProblem[] = product && filled < slots ? [{ type: "missing_photos", missing: slots - filled }] : [];
        return { index, problems: [...(await this.priceProblems(item)), ...missing] };
      }),
    );
    return { ok: lines.every((line) => line.problems.length === 0), lines };
  }

  private async priceProblems(item: Line): Promise<CartProblem[]> {
    const { productId, sizeId, colourId, qty } = item;
    try {
      const quote = await this.d.quotes.quote({ items: [{ productId, sizeId, colourId, qty }], addOnCodes: [] });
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
