import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/server/lib/errors";
import { assertSameOrigin, clientIp, jsonResponse, readJsonBody } from "@/server/lib/http";

const APP_URL = "https://secretlife.lk";

function post(headers: Record<string, string>, body = "{}"): Request {
  return new Request(`${APP_URL}/api/x`, { method: "POST", headers, body });
}

describe("assertSameOrigin", () => {
  it("accepts a matching Origin", () => {
    expect(() => assertSameOrigin(post({ origin: APP_URL }), APP_URL)).not.toThrow();
  });

  it("rejects a different Origin even if Sec-Fetch-Site claims same-origin", () => {
    const request = post({ origin: "https://evil.example", "sec-fetch-site": "same-origin" });
    expect(() => assertSameOrigin(request, APP_URL)).toThrow(ForbiddenError);
  });

  it("falls back to Sec-Fetch-Site when Origin is missing", () => {
    expect(() => assertSameOrigin(post({ "sec-fetch-site": "same-origin" }), APP_URL)).not.toThrow();
    expect(() => assertSameOrigin(post({ "sec-fetch-site": "cross-site" }), APP_URL)).toThrow(ForbiddenError);
  });

  it("rejects requests with neither header", () => {
    expect(() => assertSameOrigin(post({}), APP_URL)).toThrow(ForbiddenError);
  });
});

describe("readJsonBody", () => {
  it("parses a small JSON body", async () => {
    await expect(readJsonBody(post({}, '{"a":1}'), 100)).resolves.toEqual({ a: 1 });
  });

  it("rejects a body larger than the limit even without Content-Length", async () => {
    await expect(readJsonBody(post({}, JSON.stringify({ x: "y".repeat(200) })), 100)).rejects.toThrow(ValidationError);
  });

  it("rejects early when Content-Length declares too much", async () => {
    await expect(readJsonBody(post({ "content-length": "5000" }, "{}"), 100)).rejects.toThrow(ValidationError);
  });

  it("rejects malformed JSON", async () => {
    await expect(readJsonBody(post({}, "{nope"), 100)).rejects.toThrow(ValidationError);
  });
});

describe("jsonResponse", () => {
  it("defaults to private, no-store", () => {
    expect(jsonResponse({}).headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("keeps an explicit Cache-Control", () => {
    expect(jsonResponse({}, { headers: { "Cache-Control": "public, max-age=60" } }).headers.get("Cache-Control")).toBe(
      "public, max-age=60",
    );
  });
});

describe("clientIp", () => {
  it("reads the Cloudflare client IP header", () => {
    expect(clientIp(post({ "cf-connecting-ip": "203.0.113.7" }))).toBe("203.0.113.7");
    expect(clientIp(post({}))).toBeUndefined();
  });
});
