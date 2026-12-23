import fc from "fast-check";
import type { PriceInputs } from "@/server/modules/pricing";

/** Random but valid engine inputs (seeded per test). */
const lineArb = fc.record({
  productId: fc.uuid(),
  kind: fc.constantFrom("personalised" as const, "wall_art" as const),
  sizePriceCents: fc.integer({ min: 100, max: 10_000_000 }),
  colourSurchargeCents: fc.integer({ min: 0, max: 10_000_000 }),
  frameTypeCents: fc.integer({ min: 0, max: 10_000_000 }),
  discountPct: fc.option(fc.integer({ min: 1, max: 90 }), { nil: null }),
  qty: fc.integer({ min: 1, max: 10 }),
});

export const ordersArb: fc.Arbitrary<PriceInputs> = fc.record({
  lines: fc.array(lineArb, { minLength: 1, maxLength: 50 }),
  addOns: fc.array(fc.record({ code: fc.stringMatching(/^[a-z_]{1,10}$/), priceCents: fc.integer({ min: 0, max: 1_000_000 }) }), { maxLength: 10 }),
  delivery: fc.record({ feeCents: fc.integer({ min: 0, max: 500_000 }), freeThresholdCents: fc.integer({ min: 0, max: 50_000_000 }) }),
});
