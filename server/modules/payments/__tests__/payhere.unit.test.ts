import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { md5Hex } from "@/server/lib/md5";
import { ValidationError } from "@/server/lib/errors";
import { checkoutHash, constantTimeEqual, formatAmount, verifyNotifySig } from "../payhere";
import { isNotifyCode, NOTIFY_TRANSITIONS } from "../state";

const nodeMd5 = (text: string): string => createHash("md5").update(text, "utf8").digest("hex");
const SECRET = "MzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MA==";
const MERCHANT = "1211149";

describe("md5Hex (pure TypeScript)", () => {
  it.each([
    ["", "d41d8cd98f00b204e9800998ecf8427e"],
    ["a", "0cc175b9c0f1b6a831c399e269772661"],
    ["abc", "900150983cd24fb0d6963f7d28e17f72"],
    ["message digest", "f96b697d7cb7938d525a2f31aaf161d0"],
    ["abcdefghijklmnopqrstuvwxyz", "c3fcd3d76192e4007dfb496cca67e13b"],
    ["12345678901234567890123456789012345678901234567890123456789012345678901234567890", "57edf4a22be3c955ac49da2e2107b67a"],
  ])("matches the RFC 1321 test vector for %j", (input, expected) => {
    expect(md5Hex(input)).toBe(expected);
  });

  it("matches node:crypto across block boundaries and multi-byte characters", () => {
    for (const length of [0, 1, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 300]) {
      const text = "x".repeat(length);
      expect(md5Hex(text), `length ${length}`).toBe(nodeMd5(text));
    }
    for (const text of ["Nimali & Kasun", "ශ්‍රී ලංකාව", "🎉 SL2052-1 4190.00 LKR", "Ω≈ç√∫"]) expect(md5Hex(text)).toBe(nodeMd5(text));
  });
});

describe("checkoutHash", () => {
  it("is upper(md5(merchant_id + order_id + amount + currency + upper(md5(secret)))), built independently", () => {
    const expected = nodeMd5(`${MERCHANT}SL2052-14190.00LKR${nodeMd5(SECRET).toUpperCase()}`).toUpperCase();
    expect(checkoutHash({ merchantId: MERCHANT, orderId: "SL2052-1", amount: "4190.00", currency: "LKR", merchantSecret: SECRET })).toBe(expected);
  });

  it("changes with the amount and the attempt id", () => {
    const base = { merchantId: MERCHANT, orderId: "SL2052-1", amount: "4190.00", currency: "LKR" as const, merchantSecret: SECRET };
    expect(checkoutHash({ ...base, amount: "4190.01" })).not.toBe(checkoutHash(base));
    expect(checkoutHash({ ...base, orderId: "SL2052-2" })).not.toBe(checkoutHash(base));
  });
});

describe("verifyNotifySig", () => {
  const fields = { merchantId: MERCHANT, orderId: "SL2052-1", payhereAmount: "4190.00", payhereCurrency: "LKR", statusCode: "2" };
  const sig = nodeMd5(`${MERCHANT}SL2052-14190.00LKR2${nodeMd5(SECRET).toUpperCase()}`).toUpperCase();

  it("accepts PayHere's signature, built independently", () => {
    expect(verifyNotifySig({ ...fields, md5sig: sig }, SECRET)).toBe(true);
  });

  it("rejects a case- or whitespace-tampered signature", () => {
    for (const tampered of [sig.toLowerCase(), ` ${sig}`, `${sig} `, `${sig.slice(0, -1)}0`]) {
      expect(verifyNotifySig({ ...fields, md5sig: tampered }, SECRET), tampered).toBe(false);
    }
  });

  it("rejects a signature over other fields or another secret", () => {
    expect(verifyNotifySig({ ...fields, statusCode: "-2", md5sig: sig }, SECRET)).toBe(false);
    expect(verifyNotifySig({ ...fields, payhereAmount: "1.00", md5sig: sig }, SECRET)).toBe(false);
    expect(verifyNotifySig({ ...fields, md5sig: sig }, "another-secret")).toBe(false);
  });

  it("returns false (no throw) for a signature of a different length", () => {
    for (const md5sig of ["", "ABC", `${sig}00`]) expect(verifyNotifySig({ ...fields, md5sig }, SECRET)).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
    expect(constantTimeEqual("abcd", "abcd")).toBe(true);
  });
});

describe("formatAmount (T15)", () => {
  it.each([
    [0, "0.00"], [1, "0.01"], [5, "0.05"], [10, "0.10"], [99, "0.99"], [100, "1.00"], [1_050, "10.50"],
    [419_000, "4190.00"], [1_138_000, "11380.00"], [123_456_789, "1234567.89"],
  ])("formats %i cents as %s (two decimals, no separators)", (cents, expected) => {
    expect(formatAmount(cents)).toBe(expected);
  });

  it("refuses negative and fractional cents", () => {
    expect(() => formatAmount(-1)).toThrow(ValidationError);
    expect(() => formatAmount(10.5)).toThrow(ValidationError);
  });
});

describe("notify transition table", () => {
  it("knows PayHere's five status codes and nothing else", () => {
    expect(Object.keys(NOTIFY_TRANSITIONS).sort()).toEqual(["-1", "-2", "-3", "0", "2"]);
    expect(isNotifyCode("2")).toBe(true);
    expect(isNotifyCode("3")).toBe(false);
    expect(isNotifyCode("toString")).toBe(false);
  });

  it("only marks paid from an unpaid state, and only charges back a paid order", () => {
    expect(NOTIFY_TRANSITIONS["2"].payment.from).not.toContain("paid");
    expect(NOTIFY_TRANSITIONS["-3"].payment.from).toEqual(["paid", "partially_refunded"]);
    expect(NOTIFY_TRANSITIONS["-3"].stage.from).not.toContain("shipped");
    expect(NOTIFY_TRANSITIONS["0"].payment).toBeNull();
  });
});
