import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchPaymentStatus, PaymentStatus, type FetchPaymentStatus, type PaymentStatusProps, type RetryPayment } from "@/features/checkout";
import type { OrderPaymentStatusDto } from "@/shared/schemas/checkout";

const PENDING: OrderPaymentStatusDto = { paymentStatus: "pending", stage: "awaiting_payment" };
const PAID: OrderPaymentStatusDto = { paymentStatus: "paid", stage: "new" };
const FAILED: OrderPaymentStatusDto = { paymentStatus: "failed", stage: "awaiting_payment" };

/** Answers each poll with the next status (the last one repeats). */
function statuses(...answers: OrderPaymentStatusDto[]) {
  let call = 0;
  return vi.fn<FetchPaymentStatus>(async () => answers[Math.min(call++, answers.length - 1)] ?? null);
}

const noRetry: RetryPayment = vi.fn(async () => ({ ok: false as const, error: { code: "CONFLICT" as const, message: "Not now." } }));

function renderPage(props: Partial<PaymentStatusProps> = {}) {
  const all: PaymentStatusProps = { orderNumber: "SL2052", initial: PENDING, retryPayment: noRetry, fetchStatus: statuses(PENDING), ...props };
  render(<PaymentStatus {...all} />);
  return all;
}

/** Lets `n` polls (3 s apart) run, one at a time, so React re-renders and schedules the next. */
async function polls(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState({}, "", "/");
});

describe("checkout return page", () => {
  it("polls until PayHere's payment is recorded, then shows success and stops polling", async () => {
    const fetchStatus = statuses(PENDING, PENDING, PAID);
    renderPage({ fetchStatus });
    expect(screen.getByRole("heading", { name: "Confirming your payment…" })).toBeTruthy();
    await polls(3);
    expect(screen.getByRole("heading", { name: "Payment received — thank you" })).toBeTruthy();
    await polls(5);
    expect(fetchStatus).toHaveBeenCalledTimes(3);
    expect(fetchStatus).toHaveBeenCalledWith("SL2052");
  });

  it("shows success at once, without polling, when the order is already paid", async () => {
    const fetchStatus = statuses(PAID);
    renderPage({ initial: PAID, fetchStatus });
    expect(screen.getByRole("heading", { name: "Payment received — thank you" })).toBeTruthy();
    await polls(2);
    expect(fetchStatus).not.toHaveBeenCalled();
  });

  it("offers a retry after a failure and sends the browser to PayHere with the new attempt", async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    const retryPayment = vi.fn<RetryPayment>(async () => ({ ok: true as const, data: { type: "payhere" as const, url: "https://sandbox.payhere.lk/pay/checkout", fields: { order_id: "SL2052-2", hash: "ABC" } } }));
    renderPage({ fetchStatus: statuses(FAILED), retryPayment });
    await polls(1);
    expect(screen.getByRole("heading", { name: "Your payment didn't go through" })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try the payment again" })); });
    expect(retryPayment).toHaveBeenCalledWith({ orderNumber: "SL2052" });
    expect(submit).toHaveBeenCalledTimes(1);
    const form = document.querySelector<HTMLFormElement>("form[action='https://sandbox.payhere.lk/pay/checkout']");
    expect(form?.method).toBe("post");
    expect(form?.querySelector<HTMLInputElement>("input[name=order_id]")?.value).toBe("SL2052-2");
    submit.mockRestore();
  });

  it("shows the server's message when a retry is refused", async () => {
    renderPage({ initial: FAILED });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try the payment again" })); });
    expect(screen.getByRole("alert").textContent).toBe("Not now.");
    expect((screen.getByRole("button", { name: "Try the payment again" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("stops after 60 seconds and says we'll email the customer", async () => {
    const fetchStatus = statuses(PENDING);
    renderPage({ fetchStatus });
    await polls(19);
    expect(screen.getByRole("heading", { name: "Confirming your payment…" })).toBeTruthy();
    await polls(1);
    expect(screen.getByRole("heading", { name: "We're still waiting for PayHere" })).toBeTruthy();
    expect(screen.getByText(/We'll email you as soon as your payment is confirmed/)).toBeTruthy();
    await polls(10);
    expect(fetchStatus).toHaveBeenCalledTimes(20);
  });

  it("keeps polling through network errors", async () => {
    const fetchStatus = vi.fn<FetchPaymentStatus>().mockResolvedValueOnce(null).mockResolvedValue(PAID);
    renderPage({ fetchStatus });
    await polls(2);
    expect(screen.getByRole("heading", { name: "Payment received — thank you" })).toBeTruthy();
  });

  it("ignores the query string: a tampered URL can't change the order or the result", async () => {
    window.history.replaceState({}, "", "/checkout/complete?order=SL9999&status=paid&paymentStatus=paid");
    const fetchStatus = statuses(PENDING);
    renderPage({ fetchStatus });
    await polls(1);
    expect(fetchStatus).toHaveBeenCalledWith("SL2052");
    expect(fetchStatus).not.toHaveBeenCalledWith("SL9999");
    expect(screen.getByRole("heading", { name: "Confirming your payment…" })).toBeTruthy();
    expect(screen.getByText("Order #SL2052")).toBeTruthy();
  });

  it("explains the cancel link without claiming anything was paid", () => {
    renderPage({ variant: "cancelled" });
    expect(screen.getByRole("heading", { name: "Your payment wasn't completed" })).toBeTruthy();
  });

  it("doesn't offer a retry for an order the shop cancelled", () => {
    renderPage({ initial: { paymentStatus: "failed", stage: "cancelled" } });
    expect(screen.queryByRole("button", { name: "Try the payment again" })).toBeNull();
  });
});

describe("fetchPaymentStatus", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the owner-scoped status route without caching", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: PAID }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchPaymentStatus("SL2052")).toEqual(PAID);
    expect(fetchMock).toHaveBeenCalledWith("/api/account/orders/SL2052/status", { cache: "no-store", credentials: "same-origin" });
  });

  it("returns null for an error response or a network failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    expect(await fetchPaymentStatus("SL2052")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await fetchPaymentStatus("SL2052")).toBeNull();
  });
});
