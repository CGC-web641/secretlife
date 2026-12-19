import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CartLine } from "@/features/cart";
import { CHECKOUT_DRAFT_KEY } from "@/features/cart/cart-storage";
import { createCartStore } from "@/features/cart/cart-store";
import { CheckoutFlow, type CheckoutFlowProps, type CreateOrder, type ValidateCart } from "@/features/checkout";
import { CURRENT_TERMS } from "@/shared/legal/terms-versions";
import { checkoutOptions, pendingQuote } from "./catalog-fixtures";
import { line, renderWithCart } from "./helpers";

const okCart: ValidateCart = vi.fn(async () => ({ ok: true as const, data: { ok: true, lines: [] } }));
const lost = (): CreateOrder => vi.fn(async () => { throw new Error("network"); });
const PREFILL: CheckoutFlowProps["prefill"] = {
  email: "nimali@example.test", contactName: "Nimali Perera", phone: "0771234567",
  address: { line1: "45/2, Temple Road", line2: null, city: "Nugegoda", district: "Colombo", postalCode: "10250" },
};

/** Opens checkout as a fresh page load would: everything in memory gone, browser storage kept. */
function open(over: Partial<CheckoutFlowProps> = {}, seed: CartLine[] = []) {
  cleanup();
  const props: CheckoutFlowProps = { options: checkoutOptions(), getQuote: pendingQuote(), validateCart: okCart, createOrder: lost(), prefill: PREFILL, paymentMethods: ["card", "bank"], ...over };
  renderWithCart(<CheckoutFlow {...props} />, seed);
  return userEvent.setup();
}

/** Types a gift-free delivery change on step 2 and goes to payment. */
async function toPayment(createOrder: CreateOrder = lost()) {
  const user = open({ createOrder }, [line()]);
  await user.click(await screen.findByRole("button", { name: "Continue to delivery" }));
  const city = await screen.findByLabelText(/^City/);
  await user.clear(city);
  await user.type(city, "Kandy");
  await user.click(screen.getByRole("button", { name: "Continue to payment" }));
  await user.click(await screen.findByLabelText("Bank transfer", { exact: false }));
  await user.click(screen.getByLabelText(CURRENT_TERMS.text));
  return user;
}

describe("checkout after a reload", () => {
  it("returns to the same step with the details and payment choice, but asks for the terms again", async () => {
    await toPayment();
    open();
    expect(screen.getByRole("heading", { name: "Payment" })).toBeTruthy();
    expect(screen.getByText(/Temple Road, Kandy/)).toBeTruthy();
    expect((screen.getByLabelText("Bank transfer", { exact: false }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(CURRENT_TERMS.text) as HTMLInputElement).checked).toBe(false);
  });

  it("sends the same order key when the page was refreshed while ordering", async () => {
    const createOrder = lost();
    let user = await toPayment(createOrder);
    await user.click(screen.getByRole("button", { name: /^Place order/ }));
    user = open({ createOrder });
    await user.click(screen.getByLabelText(CURRENT_TERMS.text));
    await user.click(screen.getByRole("button", { name: /^Place order/ }));
    const keys = vi.mocked(createOrder).mock.calls.map(([input]) => input.idempotencyKey);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
  });

  it("starts at step 1 when the cart changed, keeping the address", async () => {
    await toPayment();
    cleanup();
    createCartStore().setLines((lines) => lines.map((l) => ({ ...l, qty: 2 })));
    const user = open();
    await user.click(screen.getByRole("button", { name: "Continue to delivery" }));
    expect((await screen.findByLabelText(/^City/) as HTMLInputElement).value).toBe("Kandy");
  });

  it("never shows one customer's details to another", async () => {
    await toPayment();
    open({ prefill: { email: "other@example.test", contactName: "", phone: "", address: null } });
    expect(screen.getByRole("heading", { level: 1, name: "Your photos & personalisation" })).toBeTruthy();
    expect(sessionStorage.getItem(CHECKOUT_DRAFT_KEY)).not.toContain("Kandy");
  });

  it("goes back to delivery when the saved details are no longer valid", async () => {
    await toPayment();
    const draft = JSON.parse(sessionStorage.getItem(CHECKOUT_DRAFT_KEY) ?? "{}");
    sessionStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify({ ...draft, form: { ...draft.form, neededBy: "2020-01-01" } }));
    open();
    expect(screen.getByRole("heading", { name: "Contact" })).toBeTruthy();
  });

  it("forgets the cart and the details once the order is placed", async () => {
    const user = await toPayment(vi.fn(async () => ({ ok: true as const, data: { orderNumber: "SL2052", method: "bank" as const, next: { type: "redirect" as const, url: "/checkout/success?order=SL2052" } } })));
    await user.click(screen.getByRole("button", { name: /^Place order/ }));
    expect(sessionStorage.getItem(CHECKOUT_DRAFT_KEY)).toBeNull();
    open();
    expect(screen.getByRole("heading", { name: "Your cart is empty" })).toBeTruthy();
  });
});
