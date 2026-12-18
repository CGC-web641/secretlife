import { describe, expect, it } from "vitest";
import { FakeClock } from "@/server/adapters/clock";
import { MemoryEmailAdapter } from "@/server/adapters/email/memory";
import { FakePayHereClient } from "@/server/adapters/payhere/fake";

describe("MemoryEmailAdapter", () => {
  it("records sent mail and dedupes by idempotency key", async () => {
    const email = new MemoryEmailAdapter();
    const message = { to: "a@b.lk", subject: "s", html: "h", text: "t", idempotencyKey: "k1" };
    const first = await email.send(message);
    const second = await email.send(message);
    await email.send({ ...message, idempotencyKey: "k2" });
    await email.send({ to: "c@d.lk", subject: "s", html: "h", text: "t" });
    expect(second).toEqual(first);
    expect(email.sent).toHaveLength(3);
  });
});

describe("FakePayHereClient", () => {
  it("returns only payments for the requested order id and records lookups", async () => {
    const payhere = new FakePayHereClient();
    payhere.addPayment({ paymentId: "p1", orderId: "SL2052-1", status: "success", amountCents: 419_000, currency: "LKR" });
    payhere.addPayment({ paymentId: "p2", orderId: "SL2053-1", status: "failed", amountCents: 1000, currency: "LKR" });
    await expect(payhere.retrievePayments("SL2052-1")).resolves.toHaveLength(1);
    expect(payhere.lookups).toEqual(["SL2052-1"]);
  });
});

describe("FakeClock", () => {
  it("stays frozen until moved", () => {
    const clock = new FakeClock("2026-01-01T00:00:00Z");
    expect(clock.now().toISOString()).toBe("2026-01-01T00:00:00.000Z");
    clock.advance(90_000);
    expect(clock.now().toISOString()).toBe("2026-01-01T00:01:30.000Z");
    clock.set("2027-05-05T05:05:05Z");
    expect(clock.now().getUTCFullYear()).toBe(2027);
  });

  it("returns a copy, so callers can't move time by mutating it", () => {
    const clock = new FakeClock("2026-01-01T00:00:00Z");
    clock.now().setUTCFullYear(1999);
    expect(clock.now().getUTCFullYear()).toBe(2026);
  });
});
