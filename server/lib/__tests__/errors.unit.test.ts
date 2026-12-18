import { describe, expect, it } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  GoneError,
  InternalError,
  NotFoundError,
  PaymentError,
  RateLimitedError,
  UnauthorizedError,
  ValidationError,
  ok,
  toActionResult,
  toHttp,
} from "@/server/lib/errors";

describe("toHttp", () => {
  it.each([
    [new ValidationError(), 400, "VALIDATION"],
    [new UnauthorizedError(), 401, "UNAUTHORIZED"],
    [new PaymentError(), 402, "PAYMENT"],
    [new ForbiddenError(), 403, "FORBIDDEN"],
    [new NotFoundError(), 404, "NOT_FOUND"],
    [new ConflictError(), 409, "CONFLICT"],
    [new GoneError(), 410, "GONE"],
    [new RateLimitedError(30), 429, "RATE_LIMITED"],
  ])("maps %s to its status and code", async (error, status, code) => {
    const response = toHttp(error, "req-1");
    expect(response.status).toBe(status);
    const body = (await response.json()) as { error: { code: string; requestId: string } };
    expect(body.error.code).toBe(code);
    expect(body.error.requestId).toBe("req-1");
  });

  it("hides the message of unexpected errors", async () => {
    const response = toHttp(new Error("connection string postgres://user:pw@host"), "req-2");
    const body = JSON.stringify(await response.json());
    expect(response.status).toBe(500);
    expect(body).not.toContain("postgres://");
    expect(body).toContain("INTERNAL");
  });

  it("hides the message of InternalError too", async () => {
    const body = JSON.stringify(await toHttp(new InternalError("R2 put failed"), "r").json());
    expect(body).not.toContain("R2");
  });

  it("marks error responses as private and uncacheable", () => {
    expect(toHttp(new NotFoundError(), "r").headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("sets Retry-After for rate-limited responses", () => {
    expect(toHttp(new RateLimitedError(42), "r").headers.get("Retry-After")).toBe("42");
  });
});

describe("toActionResult", () => {
  it("includes field errors for validation failures", () => {
    const result = toActionResult(new ValidationError(undefined, { email: ["Enter an email"] }));
    expect(result).toEqual({
      ok: false,
      error: { code: "VALIDATION", message: expect.any(String), fieldErrors: { email: ["Enter an email"] } },
    });
  });

  it("returns a generic failure for unexpected errors", () => {
    const result = toActionResult(new TypeError("x is undefined"));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).not.toContain("undefined");
  });

  it("wraps successful data", () => {
    expect(ok({ id: 1 })).toEqual({ ok: true, data: { id: 1 } });
  });
});
