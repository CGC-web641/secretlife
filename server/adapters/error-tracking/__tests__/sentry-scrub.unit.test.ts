import type { Breadcrumb, ErrorEvent } from "@sentry/cloudflare";
import { describe, expect, it } from "vitest";
import { buildSentryOptions } from "@/server/adapters/error-tracking/sentry";
import { scrubBreadcrumb, scrubEvent, scrubUrl } from "@/server/adapters/error-tracking/sentry-scrub";

const PROOF_TOKEN = "Zk3q9V0bX2mN7rT1yU4wE6pA8sD5fG0h";

function eventWithEverything(): ErrorEvent {
  return {
    type: undefined,
    event_id: "e1",
    message: "checkout failed for nethmi@example.lk on 0771234567",
    user: { id: "c-1", email: "nethmi@example.lk", ip_address: "203.0.113.10" },
    request: {
      method: "POST",
      url: `https://secretlife.lk/proof/${PROOF_TOKEN}?token=abc&returnTo=/account`,
      headers: { cookie: "sl_session=secret", authorization: "Bearer xyz", "user-agent": "UA" },
      cookies: { sl_session: "secret" },
      data: { email: "nethmi@example.lk", password: "hunter2" },
      query_string: "token=abc",
    },
    extra: { requestId: "r-1", customerEmail: "nethmi@example.lk", note: "call +94 77 123 4567" },
    contexts: { order: { id: "o-1", phone: "0771234567" } },
    tags: { event: "http.request_failed" },
    exception: {
      values: [
        {
          type: "Error",
          value: "no customer with email nethmi@example.lk",
          stacktrace: { frames: [{ filename: "app.js", function: "createOrder", vars: { password: "hunter2" } }] },
        },
      ],
    },
    breadcrumbs: [
      { category: "fetch", data: { url: "https://api.resend.com/emails", method: "POST" } },
      { category: "console", message: "sending otp to customer" },
      { category: "fetch", data: { url: "https://bucket.r2.dev/k?X-Amz-Signature=abc", status_code: 500 } },
    ],
  };
}

describe("scrubEvent (Sentry beforeSend)", () => {
  it("drops the user entirely", () => {
    expect(scrubEvent(eventWithEverything()).user).toBeUndefined();
  });

  it("keeps only the request method and a query-free, token-free URL", () => {
    expect(scrubEvent(eventWithEverything()).request).toEqual({ method: "POST", url: "https://secretlife.lk/proof/[token]" });
  });

  it("masks emails and phone numbers in the message and exception values", () => {
    const out = scrubEvent(eventWithEverything());
    expect(out.message).toBe("checkout failed for [redacted-email] on [redacted-phone]");
    expect(out.exception?.values?.[0]?.value).toBe("no customer with email [redacted-email]");
  });

  it("drops the bound values of a failed database query from the exception", () => {
    const event: ErrorEvent = { type: undefined, exception: { values: [{ type: "DrizzleQueryError", value: "Failed query: update orders set address = $1\nparams: 45/2, Temple Road" }] } };
    expect(scrubEvent(event).exception?.values?.[0]?.value).toBe("Failed query: update orders set address = $1\nparams: [redacted]");
  });

  it("removes local variables from stack frames but keeps the frame", () => {
    const frame = scrubEvent(eventWithEverything()).exception?.values?.[0]?.stacktrace?.frames?.[0];
    expect(frame).toEqual({ filename: "app.js", function: "createOrder" });
  });

  it("redacts personal fields in extra and contexts but keeps the requestId", () => {
    const out = scrubEvent(eventWithEverything());
    expect(out.extra).toEqual({ requestId: "r-1", customerEmail: "[redacted]", note: "call [redacted-phone]" });
    expect(out.contexts).toEqual({ order: { id: "o-1", phone: "[redacted]" } });
  });

  it("leaves no personal data or secret anywhere in the serialised event", () => {
    const serialised = JSON.stringify(scrubEvent(eventWithEverything()));
    for (const leak of ["nethmi@example.lk", "0771234567", "77 123 4567", "hunter2", "sl_session", "Bearer", PROOF_TOKEN, "token=abc", "203.0.113.10"]) {
      expect(serialised).not.toContain(leak);
    }
  });

  it("drops breadcrumbs for customer emails and OTP sends, and scrubs the rest", () => {
    const crumbs = scrubEvent(eventWithEverything()).breadcrumbs;
    expect(crumbs).toEqual([{ category: "fetch", data: { url: "https://bucket.r2.dev/k", status_code: 500 } }]);
  });
});

describe("scrubBreadcrumb (Sentry beforeBreadcrumb)", () => {
  it.each<Breadcrumb>([
    { category: "fetch", data: { url: "https://api.resend.com/emails" } },
    { category: "console", message: "Your verification code is ready" },
    { category: "console", message: "OTP resend requested" },
  ])("drops %o", (crumb) => {
    expect(scrubBreadcrumb(crumb)).toBeNull();
  });

  it("masks personal data in an ordinary breadcrumb", () => {
    expect(scrubBreadcrumb({ category: "console", message: "retry for a@b.lk" })).toEqual({ category: "console", message: "retry for [redacted-email]" });
  });
});

describe("scrubUrl", () => {
  it("keeps short path segments such as order numbers", () => {
    expect(scrubUrl("https://secretlife.lk/account/orders/SL-260214-0042?tab=proof")).toBe("https://secretlife.lk/account/orders/SL-260214-0042");
  });

  it("never echoes an unparseable value", () => {
    expect(scrubUrl("not a url with a@b.lk")).toBe("[unparseable-url]");
  });
});

describe("buildSentryOptions", () => {
  it("leaves Sentry disabled without a DSN", () => {
    expect(buildSentryOptions({ dsn: undefined, release: "abc123", environment: "production" })).toBeUndefined();
  });

  it("collects no personal data, no traces, and scrubs every event and breadcrumb", () => {
    const options = buildSentryOptions({ dsn: "https://key@o1.ingest.sentry.io/1", release: "abc123", environment: "production" });
    expect(options).toMatchObject({
      release: "abc123",
      environment: "production",
      tracesSampleRate: 0,
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    });
    expect(options?.beforeSend).toBe(scrubEvent);
    expect(options?.beforeBreadcrumb).toBe(scrubBreadcrumb);
  });

  it("omits the release when the deploy did not set one", () => {
    const options = buildSentryOptions({ dsn: "https://key@o1.ingest.sentry.io/1", release: undefined, environment: "staging" });
    expect(options).not.toHaveProperty("release");
  });
});
