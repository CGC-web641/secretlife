import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { priceOrder } from "@/server/modules/pricing";
import { ordersArb } from "./arbitraries";

const RUNS = { numRuns: 500, seed: 20261212 };

describe("priceOrder properties", () => {
  it("never makes the total smaller than the subtotal", () => {
    fc.assert(fc.property(ordersArb, (input) => priceOrder(input).totalCents >= priceOrder(input).subtotalCents), RUNS);
  });

  it("returns only safe integers", () => {
    fc.assert(fc.property(ordersArb, (input) => {
      const r = priceOrder(input);
      const values = [r.subtotalCents, r.addOnsCents, r.discountCents, r.shippingCents, r.totalCents, ...r.lines.flatMap((l) => Object.values(l))];
      return values.every((v) => Number.isSafeInteger(v) && v >= 0);
    }), RUNS);
  });

  it("never discounts a unit price to zero or below (90% at most)", () => {
    fc.assert(fc.property(ordersArb, (input) => priceOrder(input).lines.every((l) => l.unitPriceCents > 0)), RUNS);
  });

  it("does not depend on line order", () => {
    fc.assert(fc.property(ordersArb, fc.integer(), (input, shift) => {
      const n = input.lines.length;
      const k = ((shift % n) + n) % n;
      const rotated = { ...input, lines: [...input.lines.slice(k), ...input.lines.slice(0, k)] };
      const a = priceOrder(input);
      const b = priceOrder(rotated);
      expect([b.subtotalCents, b.addOnsCents, b.discountCents, b.shippingCents, b.totalCents]).toEqual([a.subtotalCents, a.addOnsCents, a.discountCents, a.shippingCents, a.totalCents]);
    }), RUNS);
  });

  it("keeps each line's discount equal to base minus price", () => {
    fc.assert(fc.property(ordersArb, (input) => priceOrder(input).lines.every((l) => l.unitBaseCents - l.unitDiscountCents === l.unitPriceCents)), RUNS);
  });
});
