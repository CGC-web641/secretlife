import { describe, expect, it, vi } from "vitest";
import { ResendEmailAdapter } from "@/server/adapters/email/resend";
import { InternalError } from "@/server/lib/errors";

const message = { to: "customer@example.lk", subject: "Your proof is ready", html: "<p>Hi</p>", text: "Hi" };

function adapterReturning(response: Response) {
  const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(response);
  return { fetchFn, adapter: new ResendEmailAdapter({ apiKey: "re_test", from: "Secret Life <o@secretlife.lk>" }, fetchFn) };
}

describe("ResendEmailAdapter", () => {
  it("posts the message with auth and idempotency headers and returns the id", async () => {
    const { fetchFn, adapter } = adapterReturning(Response.json({ id: "email_1" }));
    await expect(adapter.send({ ...message, idempotencyKey: "outbox-1", replyTo: "hello@secretlife.lk" })).resolves.toEqual({
      id: "email_1",
    });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe("https://api.resend.com/emails");
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer re_test");
    expect(headers.get("Idempotency-Key")).toBe("outbox-1");
    expect(JSON.parse(String(init?.body))).toMatchObject({ to: ["customer@example.lk"], reply_to: "hello@secretlife.lk" });
  });

  it("omits optional fields that aren't set", async () => {
    const { fetchFn, adapter } = adapterReturning(Response.json({ id: "email_2" }));
    await adapter.send(message);
    const init = fetchFn.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).has("Idempotency-Key")).toBe(false);
    expect(JSON.parse(String(init?.body))).not.toHaveProperty("reply_to");
  });

  it("adds the one-click unsubscribe headers to marketing emails (RFC 8058)", async () => {
    const { fetchFn, adapter } = adapterReturning(Response.json({ id: "email_3" }));
    await adapter.send({ ...message, unsubscribeUrl: "https://secretlife.test/api/newsletter/unsubscribe/t" });
    expect(JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body))).toMatchObject({
      headers: { "List-Unsubscribe": "<https://secretlife.test/api/newsletter/unsubscribe/t>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
  });

  it("throws on an HTTP error so the outbox retries", async () => {
    const { adapter } = adapterReturning(new Response("rate limited", { status: 429 }));
    await expect(adapter.send(message)).rejects.toThrow(InternalError);
  });

  it("throws on an unexpected response body", async () => {
    const { adapter } = adapterReturning(Response.json({ nope: true }));
    await expect(adapter.send(message)).rejects.toThrow(InternalError);
  });
});
