import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fromPrice, priceOrder, unitPrice } from "@/server/modules/pricing";
import { previewOrder, previewUnitPrice, salePriceCents } from "@/shared/pricing-display";
import { ordersArb } from "./arbitraries";

// The display mirror (`shared/pricing-display.ts`) must agree with the engine to the cent.

describe("display parity", () => {
  it("previewOrder equals priceOrder on 500 random carts", () => {
    fc.assert(fc.property(ordersArb, (input) => {
      expect(previewOrder(input)).toEqual(priceOrder(input));
    }), { numRuns: 500, seed: 5 });
  });

  it("previewUnitPrice equals unitPrice", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 10_000_000 }), fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 0, max: 1_000_000 }), fc.option(fc.integer({ min: 1, max: 90 }), { nil: null }), (size, surcharge, frame, pct) => {
      expect(previewUnitPrice(size, surcharge, frame, pct)).toEqual(unitPrice(size, surcharge, frame, pct));
    }), { numRuns: 500, seed: 7 });
  });

  it("salePriceCents equals the engine's single-size from price", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 10_000_000 }), fc.option(fc.integer({ min: 1, max: 90 }), { nil: null }), (cents, pct) => {
      expect(salePriceCents(cents, pct)).toBe(fromPrice([cents], 0, pct));
    }), { numRuns: 500, seed: 11 });
  });

  it("previewOrder returns zeros for an empty cart (the engine refuses one)", () => {
    expect(previewOrder({ lines: [], addOns: [], delivery: { feeCents: 40_000, freeThresholdCents: 1_200_000 } }).totalCents).toBe(0);
  });
});
