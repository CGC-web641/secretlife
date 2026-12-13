import { describe, expect, it } from "vitest";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { privateHeaders } from "@/lib/private-headers.mjs";

// The headers next.config.mjs sends (prompt 10): proof links and order pages are private, never
// indexed and never leak their URL through Referer. Matched with Next's own path matcher.

function headersFor(pathname: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rule of privateHeaders()) {
    if (getPathMatch(rule.source)(pathname) === false) continue;
    for (const { key, value } of rule.headers) out[key] = value;
  }
  return out;
}

const SECRET = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };

describe("private page headers", () => {
  it.each([
    "/proof/abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ",
    "/account/orders",
    "/account/orders/SL-260101-ABCD",
    "/account/orders/SL-260101-ABCD/proof",
    "/account/orders/SL-260101-ABCD/receipt",
  ])("%s is no-store, noindex and no-referrer", (path) => {
    expect(headersFor(path)).toEqual(SECRET);
  });

  it("other account and auth pages stay no-store", () => {
    expect(headersFor("/account/profile")).toEqual({ "Cache-Control": "private, no-store" });
    expect(headersFor("/login")).toEqual({ "Cache-Control": "private, no-store" });
    expect(headersFor("/checkout")).toEqual({ "Cache-Control": "private, no-store" });
  });

  it("public pages get none of them", () => {
    expect(headersFor("/")).toEqual({});
    expect(headersFor("/products/rose-frame")).toEqual({});
    expect(headersFor("/proofing-guide")).toEqual({});
  });
});
