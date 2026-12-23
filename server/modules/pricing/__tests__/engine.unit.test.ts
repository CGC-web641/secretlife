import { describe, expect, it } from "vitest";
import { priceOrder, PricingInputError, unitPrice, type PriceInputs } from "@/server/modules/pricing";

const DELIVERY = { feeCents: 40_000, freeThresholdCents: 1_200_000 };

type Line = PriceInputs["lines"][number];
const line = (overrides: Partial<Line> = {}): Line => ({
  productId: "p1", kind: "personalised", sizePriceCents: 549_000, colourSurchargeCents: 0, frameTypeCents: 0, discountPct: null, qty: 1, ...overrides,
});
const order = (lines: Line[], extra: Partial<PriceInputs> = {}): PriceInputs => ({ lines, addOns: [], delivery: DELIVERY, ...extra });

describe("unitPrice", () => {
  it("charges the size price plus the surcharge when there is no discount", () => {
    expect(unitPrice(549_000, 30_000, 0, null)).toEqual({ base: 579_000, discount: 0, price: 579_000 });
  });

  it.each([
    [10, 10_000, 9_000],
    [15, 10_000, 8_500],
    [25, 10_000, 7_500],
    [90, 10_000, 1_000],
  ])("takes %i%% off", (pct, base, price) => {
    expect(unitPrice(base, 0, 0, pct)).toEqual({ base, discount: base - price, price });
  });

  it("rounds half up to the nearest cent (4990 at 15% is 4241.5 → 4242)", () => {
    expect(unitPrice(4_990, 0, 0, 15)).toEqual({ base: 4_990, discount: 748, price: 4_242 });
  });

  it("rounds just below half down (4989 at 15% is 4240.65 → 4241)", () => {
    expect(unitPrice(4_989, 0, 0, 15).price).toBe(4_241);
  });

  it("rounds just above half up (4991 at 15% is 4242.35 → 4242; 4993 → 4244.05 → 4244)", () => {
    expect(unitPrice(4_991, 0, 0, 15).price).toBe(4_242);
    expect(unitPrice(4_993, 0, 0, 15).price).toBe(4_244);
  });

  it("applies the discount to the colour surcharge too", () => {
    // (4000 + 990) at 15% = 4241.5 → 4242, not 4000 × 0.85 + 990 = 4390.
    expect(unitPrice(4_000, 990, 0, 15)).toEqual({ base: 4_990, discount: 748, price: 4_242 });
  });

  it("adds the frame type price and discounts it with the rest", () => {
    // (4000 + 490 + 500) at 15% = 4241.5 → 4242.
    expect(unitPrice(4_000, 490, 500, 15)).toEqual({ base: 4_990, discount: 748, price: 4_242 });
    expect(unitPrice(549_000, 0, 120_000, null)).toEqual({ base: 669_000, discount: 0, price: 669_000 });
  });

  it.each([
    ["a negative frame type price", -1],
    ["a fractional frame type price", 0.5],
  ])("throws on %s", (_label, frame) => {
    expect(() => unitPrice(1_000, 0, frame, null)).toThrow(PricingInputError);
  });

  it.each([
    ["a zero size price", 0, 0, null],
    ["a negative size price", -100, 0, null],
    ["a fractional size price", 100.5, 0, null],
    ["a negative surcharge", 1_000, -1, null],
    ["a fractional surcharge", 1_000, 0.5, null],
    ["a discount above 90%", 1_000, 0, 91],
    ["a zero discount", 1_000, 0, 0],
    ["a fractional discount", 1_000, 0, 12.5],
  ])("throws on %s", (_label, size, surcharge, pct) => {
    expect(() => unitPrice(size, surcharge, 0, pct)).toThrow(PricingInputError);
  });
});

describe("priceOrder", () => {
  it("multiplies the unit price by the quantity", () => {
    const result = priceOrder(order([line({ sizePriceCents: 4_990, discountPct: 15, qty: 3 })]));
    expect(result.lines).toEqual([{ unitBaseCents: 4_990, unitDiscountCents: 748, unitPriceCents: 4_242, lineTotalCents: 12_726 }]);
    expect(result.discountCents).toBe(748 * 3);
  });

  it("adds several lines into the subtotal", () => {
    const result = priceOrder(order([line({ sizePriceCents: 100_000 }), line({ sizePriceCents: 250_000, colourSurchargeCents: 30_000, qty: 2 })]));
    expect(result.subtotalCents).toBe(100_000 + 280_000 * 2);
  });

  it("sums the add-ons", () => {
    const result = priceOrder(order([line()], { addOns: [{ code: "express", priceCents: 150_000 }, { code: "giftwrap", priceCents: 35_000 }] }));
    expect(result.addOnsCents).toBe(185_000);
  });

  it("charges delivery below the threshold", () => {
    expect(priceOrder(order([line({ sizePriceCents: 1_199_999 })])).shippingCents).toBe(40_000);
  });

  it("makes delivery free at exactly the threshold", () => {
    expect(priceOrder(order([line({ sizePriceCents: 1_200_000 })])).shippingCents).toBe(0);
  });

  it("makes delivery free above the threshold", () => {
    expect(priceOrder(order([line({ sizePriceCents: 1_500_000 })])).shippingCents).toBe(0);
  });

  it("compares the threshold with the subtotal only, ignoring add-ons", () => {
    const result = priceOrder(order([line({ sizePriceCents: 1_100_000 })], { addOns: [{ code: "express", priceCents: 150_000 }] }));
    expect(result.shippingCents).toBe(40_000);
  });

  it("compares the threshold after discounts", () => {
    // 1,300,000 at 10% = 1,170,000: below the threshold.
    expect(priceOrder(order([line({ sizePriceCents: 1_300_000, discountPct: 10 })])).shippingCents).toBe(40_000);
  });

  it("makes the total the sum of its parts", () => {
    const result = priceOrder(order([line({ sizePriceCents: 4_990, discountPct: 15, qty: 2 }), line({ sizePriceCents: 279_200 })], { addOns: [{ code: "giftwrap", priceCents: 35_000 }] }));
    expect(result.totalCents).toBe(result.subtotalCents + result.addOnsCents + result.shippingCents);
    expect(result.subtotalCents).toBe(result.lines.reduce((sum, l) => sum + l.lineTotalCents, 0));
  });

  it.each([0, 11, 1.5, -1])("throws on quantity %s", (qty) => {
    expect(() => priceOrder(order([line({ qty })]))).toThrow(PricingInputError);
  });

  it("throws on a non-integer, negative or zero line price", () => {
    expect(() => priceOrder(order([line({ sizePriceCents: 0 })]))).toThrow(PricingInputError);
    expect(() => priceOrder(order([line({ sizePriceCents: -5 })]))).toThrow(PricingInputError);
    expect(() => priceOrder(order([line({ sizePriceCents: 10.25 })]))).toThrow(PricingInputError);
  });

  it("throws on a negative or fractional add-on, fee or threshold", () => {
    expect(() => priceOrder(order([line()], { addOns: [{ code: "x", priceCents: -1 }] }))).toThrow(PricingInputError);
    expect(() => priceOrder(order([line()], { addOns: [{ code: "x", priceCents: 1.5 }] }))).toThrow(PricingInputError);
    expect(() => priceOrder(order([line()], { delivery: { feeCents: -1, freeThresholdCents: 0 } }))).toThrow(PricingInputError);
    expect(() => priceOrder(order([line()], { delivery: { feeCents: 0, freeThresholdCents: 0.5 } }))).toThrow(PricingInputError);
  });

  it("accepts a free add-on and free delivery settings", () => {
    const result = priceOrder(order([line()], { addOns: [{ code: "card", priceCents: 0 }], delivery: { feeCents: 0, freeThresholdCents: 0 } }));
    expect(result.totalCents).toBe(549_000);
  });

  it("throws on an order without lines", () => {
    expect(() => priceOrder(order([]))).toThrow(PricingInputError);
  });
});
