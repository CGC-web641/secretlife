import { beforeEach, describe, expect, it } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { HttpPayHereClient } from "@/server/adapters/payhere/http";
import { InternalError, PaymentError } from "@/server/lib/errors";
import { PayHereEmulator } from "@/tests/setup/payhere-emulator";

let emulator: PayHereEmulator;
let clock: FakeClock;
let client: HttpPayHereClient;

beforeEach(() => {
  emulator = new PayHereEmulator();
  clock = new FakeClock();
  client = new HttpPayHereClient({ mode: "sandbox", appId: "app-id", appSecret: "app-secret" }, clock, emulator.fetch);
});

describe("HttpPayHereClient", () => {
  it("gets an OAuth token with Basic base64(appId:appSecret) and client_credentials", async () => {
    await client.retrievePayments("SL2052-1");
    const [token, search] = emulator.requests;
    expect(token).toMatchObject({ method: "POST", url: "https://sandbox.payhere.lk/merchant/v1/oauth/token", body: "grant_type=client_credentials" });
    expect(token?.headers.get("authorization")).toBe(`Basic ${btoa("app-id:app-secret")}`);
    expect(token?.headers.get("content-type")).toBe("application/x-www-form-urlencoded");
    expect(search?.url).toBe("https://sandbox.payhere.lk/merchant/v1/payment/search?order_id=SL2052-1");
    expect(search?.headers.get("authorization")).toBe("Bearer token-1");
  });

  it("reuses the token until a minute before it expires, then gets a new one", async () => {
    await client.retrievePayments("SL2052-1");
    await client.retrievePayments("SL2052-1");
    expect(emulator.tokensIssued).toBe(1);
    clock.advance(540_000);
    await client.retrievePayments("SL2052-1");
    expect(emulator.tokensIssued).toBe(2);
  });

  it("uses the live host in live mode", async () => {
    const live = new HttpPayHereClient({ mode: "live", appId: "a", appSecret: "b" }, clock, emulator.fetch);
    await live.retrievePayments("SL2052-1");
    expect(emulator.requests[0]?.url).toBe("https://www.payhere.lk/merchant/v1/oauth/token");
  });

  it("maps PayHere's statuses and decimal amounts", async () => {
    emulator.payments.push(
      { paymentId: "1", orderId: "SL2052-1", status: "chargedback", amountCents: 419_050, currency: "LKR" },
      { paymentId: "2", orderId: "SL2052-1", status: "refunded", amountCents: 100, currency: "LKR" },
      { paymentId: "3", orderId: "SL2052-1", status: "failed", amountCents: 100, currency: "LKR" },
    );
    expect((await client.retrievePayments("SL2052-1")).map((p) => [p.paymentId, p.status, p.amountCents])).toEqual([
      ["1", "chargedback", 419_050], ["2", "refunded", 100], ["3", "pending", 100],
    ]);
  });

  it("sends a partial refund with a string amount, and a full one without", async () => {
    emulator.payments.push({ paymentId: "320027150501", orderId: "SL2052-1", status: "success", amountCents: 589_000, currency: "LKR" });
    expect(await client.refund({ paymentId: "320027150501", amount: "100.50", description: "Damaged" })).toEqual({ reference: "560034010257" });
    await client.refund({ paymentId: "320027150501", amount: null, description: "Damaged" });
    const bodies = emulator.requests.filter((r) => r.url.endsWith("/payment/refund")).map((r) => JSON.parse(r.body) as unknown);
    expect(bodies).toEqual([{ payment_id: "320027150501", description: "Damaged", amount: "100.50" }, { payment_id: "320027150501", description: "Damaged" }]);
  });

  it("throws PaymentError when PayHere refuses a refund", async () => {
    await expect(client.refund({ paymentId: "unknown", amount: null, description: "x" })).rejects.toThrow(PaymentError);
  });

  it("throws InternalError for HTTP errors, rejected credentials and unexpected bodies", async () => {
    emulator.nextResponse = { status: 500, body: {} };
    await expect(client.retrievePayments("SL2052-1")).rejects.toThrow(InternalError);
    emulator.nextResponse = { status: 200, body: { nope: true } };
    await expect(client.retrievePayments("SL2052-1")).rejects.toThrow(InternalError);
    await client.retrievePayments("SL2052-1");
    emulator.nextResponse = { status: 200, body: { status: -2, msg: "Authentication error", data: null } };
    await expect(client.retrievePayments("SL2052-1")).rejects.toThrow(InternalError);
    emulator.nextResponse = { status: 200, body: { status: 1, data: [{ payment_id: 1, order_id: "SL2052-1", status: "RECEIVED", currency: "LKR", amount: "-5" }] } };
    await expect(client.retrievePayments("SL2052-1")).rejects.toThrow(InternalError);
    emulator.nextResponse = { status: 200, body: { status: "weird" } };
    await expect(client.refund({ paymentId: "1", amount: null, description: "x" })).rejects.toThrow(InternalError);
  });

  it("throws InternalError when the token request fails", async () => {
    emulator.nextResponse = { status: 401, body: { error: "unauthorized" } };
    await expect(client.retrievePayments("SL2052-1")).rejects.toThrow(InternalError);
    emulator.nextResponse = { status: 200, body: { token: "x" } };
    await expect(client.retrievePayments("SL2052-1")).rejects.toThrow(InternalError);
  });
});
