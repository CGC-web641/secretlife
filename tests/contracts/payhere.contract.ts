import { beforeEach, describe, expect, it } from "vitest";
import type { PayHereClient, PayHerePaymentRecord } from "@/server/adapters/payhere/types";
import { PaymentError } from "@/server/lib/errors";

export interface PayHereFixture {
  readonly client: PayHereClient;
  /** Makes PayHere hold a payment (sandbox state for the real client, memory for the fake). */
  seed(record: PayHerePaymentRecord): void;
  /** The next refund is refused by PayHere. */
  declineNextRefund(): void;
}

/** Behaviour every PayHereClient must share (Liskov): run against each implementation. */
export function describePayHereContract(name: string, setup: () => Promise<PayHereFixture>): void {
  describe(`PayHereClient contract: ${name}`, () => {
    let fixture: PayHereFixture;
    const paid: PayHerePaymentRecord = { paymentId: "320025071278", orderId: "SL2052-1", status: "success", amountCents: 589_000, currency: "LKR" };

    beforeEach(async () => {
      fixture = await setup();
    });

    it("finds no payments for an order PayHere doesn't know", async () => {
      await expect(fixture.client.retrievePayments("SL9999-1")).resolves.toEqual([]);
    });

    it("returns a payment with its status, amount in cents and currency", async () => {
      fixture.seed(paid);
      await expect(fixture.client.retrievePayments("SL2052-1")).resolves.toEqual([paid]);
    });

    it("returns only the asked order's payments", async () => {
      fixture.seed(paid);
      fixture.seed({ ...paid, paymentId: "320025071279", orderId: "SL2053-1" });
      expect((await fixture.client.retrievePayments("SL2053-1")).map((p) => p.paymentId)).toEqual(["320025071279"]);
    });

    it("refunds with a non-empty reference", async () => {
      fixture.seed(paid);
      const { reference } = await fixture.client.refund({ paymentId: paid.paymentId, amount: "1000.00", description: "Damaged" });
      expect(reference.length).toBeGreaterThan(0);
    });

    it("throws PaymentError when PayHere refuses a refund", async () => {
      fixture.seed(paid);
      fixture.declineNextRefund();
      await expect(fixture.client.refund({ paymentId: paid.paymentId, amount: null, description: "Damaged" })).rejects.toThrow(PaymentError);
    });
  });
}
