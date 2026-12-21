import { describe, expect, it } from "vitest";
import { PhoneNumber } from "@/server/domain/phone-number";
import { ValidationError } from "@/server/lib/errors";
import { CURRENT_TERMS } from "@/shared/legal/terms-versions";
import { addDays, colomboDate, isIsoDate } from "@/shared/colombo-date";
import { normaliseLkMobile } from "@/shared/phone";
import { createOrderSchema, createOrderSchemaAt, type CreateOrderInput } from "@/shared/schemas/checkout";
import { lineProblems, reusedPhotos } from "../domain/line-rules";
import type { CheckoutProductRecord } from "../ports";

const ID = "00000000-0000-4000-8000-000000000001";
const ID2 = "00000000-0000-4000-8000-000000000002";
const TODAY = "2026-03-10";

function input(overrides: Record<string, unknown> = {}): CreateOrderInput {
  return {
    idempotencyKey: ID, items: [{ productId: ID, sizeId: ID, colourId: ID, qty: 1, photoUploadIds: [ID], personalisation: { names: "A" } }],
    addOnCodes: [], contactName: "Nimali Perera", phone: "0771234567", address: "45/2, Temple Road", city: "Nugegoda", district: "Colombo",
    postalCode: "10250", proofChannel: "whatsapp", paymentMethod: "card", termsVersion: CURRENT_TERMS.version, acceptTerms: true,
    ...overrides,
  } as CreateOrderInput;
}

const errorsOf = (value: unknown): string[] => {
  const result = createOrderSchema(TODAY).safeParse(value);
  return result.success ? [] : result.error.issues.map((i) => i.path.join("."));
};

const product = (overrides: Partial<CheckoutProductRecord> = {}): CheckoutProductRecord =>
  ({ id: ID, name: "Frame", slug: "frame", kind: "personalised", photoSlots: 2, textFields: ["names", "date", "message", "title"], soldOut: false, stockQuantity: null, ...overrides });

describe("checkout schema", () => {
  it("accepts a valid order and normalises the phone", () => {
    const parsed = createOrderSchema(TODAY).parse(input());
    expect(parsed).toMatchObject({ phone: "+94771234567", neededBy: null, apartment: null, saveAddress: false });
  });

  it.each([["0771234567"], ["077 123 4567"], ["+94 77 123 4567"], ["0094771234567"], ["94771234567"]])("normalises %s to +94771234567", (raw) => {
    expect(normaliseLkMobile(raw)).toBe("+94771234567");
  });

  it.each([["0112345678"], ["011 234 5678"], ["077123456"], ["+44 7700 900123"], ["abc"]])("rejects %s (landline or not a mobile)", (raw) => {
    expect(normaliseLkMobile(raw)).toBeNull();
    expect(errorsOf(input({ phone: raw }))).toContain("phone");
  });

  it("PhoneNumber validates and compares", () => {
    expect(PhoneNumber.parse("0771234567").equals(PhoneNumber.parse("+94 77 123 4567"))).toBe(true);
    expect(String(PhoneNumber.parse("0771234567"))).toBe("+94771234567");
    expect(() => PhoneNumber.parse("0112345678")).toThrow(ValidationError);
  });

  it("accepts the 25 districts only", () => {
    expect(errorsOf(input({ district: "Kandy" }))).toEqual([]);
    expect(errorsOf(input({ district: "Atlantis" }))).toContain("district");
  });

  it("limits the needed-by date to today … today + 365 days (Asia/Colombo)", () => {
    expect(errorsOf(input({ neededBy: TODAY }))).toEqual([]);
    expect(errorsOf(input({ neededBy: "2027-03-10" }))).toEqual([]);
    expect(errorsOf(input({ neededBy: "2026-03-09" }))).toEqual(["neededBy"]);
    expect(errorsOf(input({ neededBy: "2027-03-11" }))).toEqual(["neededBy"]);
    expect(errorsOf(input({ neededBy: "2026-02-30" }))).toEqual(["neededBy"]);
  });

  it("uses the Colombo date, which is ahead of UTC in the evening", () => {
    expect(colomboDate(new Date("2026-03-09T19:00:00Z"))).toBe(TODAY);
    expect(createOrderSchemaAt(new Date("2026-03-09T19:00:00Z")).safeParse(input({ neededBy: "2026-03-09" })).success).toBe(false);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(isIsoDate("2026-13-01")).toBe(false);
  });

  it.each([
    ["an order total", { totalCents: 1 }],
    ["a price", { price: 1 }],
    ["an unknown field", { coupon: "FREE" }],
  ])("rejects %s (strict)", (_name, extra) => {
    expect(errorsOf(input(extra)).length).toBeGreaterThan(0);
  });

  it("rejects a price on an item", () => {
    const base = input();
    expect(errorsOf({ ...base, items: base.items.map((i) => ({ ...i, unitPrice: 1 })) })).toEqual(["items.0"]);
  });

  it("requires accepting the terms and a known payment method", () => {
    expect(errorsOf(input({ acceptTerms: false }))).toContain("acceptTerms");
    expect(errorsOf(input({ paymentMethod: "koko" }))).toContain("paymentMethod");
  });
});

describe("line rules", () => {
  it("needs exactly one photo per slot", () => {
    expect(lineProblems({ photoUploadIds: [ID, ID2], personalisation: { names: "A", title: "T" } }, product(), "items.0")).toEqual({});
    expect(Object.keys(lineProblems({ photoUploadIds: [ID], personalisation: { names: "A", title: "T" } }, product(), "items.0"))).toEqual(["items.0.photoUploadIds"]);
  });

  it("takes no photos for wall art", () => {
    const art = product({ kind: "wall_art", photoSlots: 0, textFields: [] });
    expect(lineProblems({ photoUploadIds: [], personalisation: {} }, art, "items.0")).toEqual({});
    expect(lineProblems({ photoUploadIds: [ID], personalisation: {} }, art, "items.0")).toEqual({ "items.0.photoUploadIds": ["This item doesn't take photos."] });
  });

  it("allows only the product's text fields, requires names and title, and leaves date and message optional", () => {
    const p = product({ photoSlots: 1, textFields: ["names", "date"] });
    expect(lineProblems({ photoUploadIds: [ID], personalisation: { names: "A" } }, p, "items.0")).toEqual({});
    expect(Object.keys(lineProblems({ photoUploadIds: [ID], personalisation: { names: " ", title: "x" } }, p, "items.0")).sort()).toEqual([
      "items.0.personalisation.names", "items.0.personalisation.title",
    ]);
  });

  it("finds a photo reused across items", () => {
    expect(reusedPhotos([{ photoUploadIds: [ID], personalisation: {} }, { photoUploadIds: [ID2, ID], personalisation: {} }])).toEqual({
      "items.1.photoUploadIds": ["Each photo can be used once. Upload it again for this item."],
    });
  });
});
