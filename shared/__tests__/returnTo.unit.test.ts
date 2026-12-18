import { describe, expect, it } from "vitest";
import { DEFAULT_RETURN_TO, isSafeReturnTo, safeReturnTo } from "@/shared/return-to";

describe("returnTo", () => {
  it.each(["/checkout", "/account", "/account/orders/SL2052", "/products/rose-frame?size=a4", "/collections/birthday", "/proof/abcdefghijklmnopqrstuvwxyzABCDEFG-_0123456"])(
    "accepts the allowlisted relative path %s",
    (value) => {
      expect(isSafeReturnTo(value)).toBe(true);
      expect(safeReturnTo(value)).toBe(value);
    },
  );

  it.each([
    "//evil.com",
    "//evil.com/checkout",
    "https://evil.com",
    "https://evil.com/checkout",
    "/\\evil.com",
    "/checkout\\..\\admin",
    "javascript:alert(1)",
    "/admin",
    "/admin/login",
    "/checkoutx",
    "/accounting",
    "/proofx",
    "/account/../admin",
    "/account/%2e%2e/admin",
    "/account\n",
    " /account",
    "",
    `/account/${"a".repeat(300)}`,
  ])("rejects %j and falls back to the account page", (value) => {
    expect(isSafeReturnTo(value)).toBe(false);
    expect(safeReturnTo(value)).toBe(DEFAULT_RETURN_TO);
  });

  it("falls back when the parameter is missing", () => {
    expect(safeReturnTo(null)).toBe(DEFAULT_RETURN_TO);
    expect(safeReturnTo(undefined)).toBe(DEFAULT_RETURN_TO);
  });
});
