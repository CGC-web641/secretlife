import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CartLine } from "@/features/cart";
import { CheckoutFlow, type CheckoutFlowProps, type CreateOrder, type ValidateCart } from "@/features/checkout";
import { formatLkr } from "@/shared/format";
import { CURRENT_TERMS } from "@/shared/legal/terms-versions";
import type { ActionResult } from "@/shared/action-result";
import type { CreateOrderResultDto } from "@/shared/schemas/checkout";
import { navigation } from "@/tests/setup/navigation-mock";
import { checkoutOptions, fakeGetQuote, pendingQuote } from "./catalog-fixtures";
import { imageFile, line, renderWithCart } from "./helpers";

const PREFILL: CheckoutFlowProps["prefill"] = {
  email: "nimali@example.test", contactName: "Nimali Perera", phone: "0771234567",
  address: { line1: "45/2, Temple Road", line2: null, city: "Nugegoda", district: "Colombo", postalCode: "10250" },
};

const okCart: ValidateCart = vi.fn(async (input: Parameters<ValidateCart>[0]) => ({ ok: true as const, data: { ok: true, lines: input.items.map((_: unknown, index: number) => ({ index, problems: [] })) } }));
const placed = (): CreateOrder => vi.fn(async () => ({ ok: true as const, data: { orderNumber: "SL2052", method: "bank" as const, next: { type: "redirect" as const, url: "/checkout/success?order=SL2052" } } }));

function renderCheckout(props: Partial<CheckoutFlowProps> = {}, seed: CartLine[] = []) {
  const all: CheckoutFlowProps = { options: checkoutOptions(), getQuote: pendingQuote(), validateCart: okCart, createOrder: placed(), prefill: PREFILL, allowSample: true, paymentMethods: ["card", "bank"], ...props };
  renderWithCart(<CheckoutFlow {...all} />, seed);
  return { user: userEvent.setup(), props: all };
}

async function withSampleCart() {
  const { user } = renderCheckout();
  await user.click(screen.getByRole("button", { name: "Load sample cart" }));
  return user;
}

/** Fills every empty photo slot in the sample cart (4 + 1 = 5 slots). */
async function uploadAllPhotos(user: ReturnType<typeof userEvent.setup>) {
  for (let i = 0; i < 5; i++) {
    const [next] = screen.getAllByLabelText(/^Upload photo \d$/);
    if (!next) throw new Error("expected another empty photo slot");
    await user.upload(next, imageFile(`photo-${i}.jpg`));
  }
  expect(screen.queryAllByLabelText(/^Upload photo \d$/)).toHaveLength(0);
}

/** A one-line cart that is ready to order: walk through steps 1 and 2. */
async function atPaymentStep(props: Partial<CheckoutFlowProps> = {}) {
  const { user, props: all } = renderCheckout(props, [line()]);
  await user.click(await screen.findByRole("button", { name: "Continue to delivery" }));
  await user.click(await screen.findByRole("button", { name: "Continue to payment" }));
  await screen.findByRole("heading", { name: "Payment" });
  return { user, props: all };
}

describe("Checkout page", () => {
  it("offers a sample cart only when allowed", async () => {
    await withSampleCart();
    expect(screen.getByRole("heading", { level: 1, name: "Your photos & personalisation" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sage Botanical Wall Art" })).toBeTruthy();
  });

  it("hides the sample cart in production", () => {
    renderCheckout({ allowSample: false });
    expect(screen.queryByRole("button", { name: "Load sample cart" })).toBeNull();
  });

  it("blocks Continue on step 1 while photos are missing, without asking the server", async () => {
    const validateCart = vi.fn(okCart);
    const { user } = renderCheckout({ validateCart, allowSample: true });
    await user.click(screen.getByRole("button", { name: "Load sample cart" }));
    await user.click(screen.getByRole("button", { name: "Continue to delivery" }));
    expect(screen.getByRole("alert").textContent).toContain("Please add 5 more photos to continue.");
    expect(validateCart).not.toHaveBeenCalled();
  });

  it("checks the cart on the server before moving to delivery", async () => {
    const user = await withSampleCart();
    await uploadAllPhotos(user);
    await user.click(screen.getByRole("button", { name: "Continue to delivery" }));
    expect(await screen.findByRole("heading", { name: "Contact" })).toBeTruthy();
    expect(okCart).toHaveBeenCalledWith({ items: expect.arrayContaining([expect.objectContaining({ shownUnitCents: 704_700, photoUploadIds: expect.any(Array) })]) });
  });

  it("stays on step 1 and explains a problem the server found", async () => {
    const validateCart: ValidateCart = vi.fn(async () => ({ ok: true as const, data: { ok: false, lines: [{ index: 0, problems: [{ type: "unavailable" as const, field: "sizeId" as const, message: "This size is no longer available for this product." }] }] } }));
    const { user } = renderCheckout({ validateCart }, [line()]);
    await user.click(await screen.findByRole("button", { name: "Continue to delivery" }));
    expect(await screen.findByText("This size is no longer available for this product.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Contact" })).toBeNull();
  });

  it("stops at a sold-out item until it is removed", async () => {
    const validateCart: ValidateCart = vi.fn(async (input: Parameters<ValidateCart>[0]) => ({ ok: true as const, data: { ok: input.items.length === 1, lines: input.items.map((_: unknown, index: number) => ({ index, problems: index === 1 ? [{ type: "sold_out" as const }] : [] })) } }));
    const { user } = renderCheckout({ validateCart }, [line(), line({ key: "line-2", name: "Sage Print", kind: "wall_art", photoSlots: 0, photos: [] })]);
    await user.click(await screen.findByRole("button", { name: "Continue to delivery" }));
    expect(await screen.findByText("This item is sold out. Remove it from your cart to continue.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Contact" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Remove Sage Print" }));
    await user.click(screen.getByRole("button", { name: "Continue to delivery" }));
    expect(await screen.findByRole("heading", { name: "Contact" })).toBeTruthy();
  });

  it("offers the number left when the cart asks for more", async () => {
    const validateCart: ValidateCart = vi.fn(async (input: Parameters<ValidateCart>[0]) => ({ ok: true as const, data: { ok: true, lines: input.items.map((item, index) => ({ index, problems: item.qty > 2 ? [{ type: "not_enough_stock" as const, available: 2 }] : [] })) } }));
    const { user } = renderCheckout({ validateCart }, [line({ name: "Sage Print", kind: "wall_art", photoSlots: 0, photos: [], qty: 3 })]);
    await user.click(await screen.findByRole("button", { name: "Continue to delivery" }));
    expect(await screen.findByText("Only 2 left. Lower the quantity to continue.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Contact" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Change Sage Print to 2" }));
    expect(screen.queryByText(/Only 2 left/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Continue to delivery" }));
    expect(await screen.findByRole("heading", { name: "Contact" })).toBeTruthy();
  });

  it("lets a price change through as a warning", async () => {
    const validateCart: ValidateCart = vi.fn(async () => ({ ok: true as const, data: { ok: false, lines: [{ index: 0, problems: [{ type: "price_changed" as const, oldUnit: 349_000, newUnit: 359_000 }] }] } }));
    const { user } = renderCheckout({ validateCart }, [line()]);
    await user.click(await screen.findByRole("button", { name: "Continue to delivery" }));
    expect(await screen.findByRole("heading", { name: "Contact" })).toBeTruthy();
  });

  it("pre-fills delivery from the account and validates with the shared schema", async () => {
    const { user } = renderCheckout({ prefill: { ...PREFILL, phone: "", address: null } }, [line()]);
    await user.click(await screen.findByRole("button", { name: "Continue to delivery" }));
    expect((screen.getByLabelText(/^Full name/) as HTMLInputElement).value).toBe("Nimali Perera");
    expect(screen.getByText("nimali@example.test")).toBeTruthy();
    await user.type(screen.getByLabelText(/^Mobile number/), "0112345678");
    await user.click(screen.getByRole("button", { name: "Continue to payment" }));
    expect(screen.getByLabelText(/^Mobile number/).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText(/^Address/).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("heading", { name: "Contact" })).toBeTruthy();
  });

  it("says the WhatsApp proof goes to the number ending in its last 3 digits, and the confirmation by email", async () => {
    const { user } = renderCheckout({}, [line()]);
    await user.click(await screen.findByRole("button", { name: "Continue to delivery" }));
    const note = screen.getByText(/design proof on WhatsApp/);
    expect(note.textContent).toBe("We'll send your design proof on WhatsApp to the number ending in •••567. Your order confirmation goes to nimali@example.test.");
    expect(note.textContent).not.toContain("0771234567");
  });

  it("says the proof and confirmation go by email when email was chosen", async () => {
    const { user } = renderCheckout({}, [line()]);
    await user.click(await screen.findByRole("radio", { name: "Email" }));
    await user.click(screen.getByRole("button", { name: "Continue to delivery" }));
    expect(screen.getByText(/We'll send your confirmation and proof to/).textContent).toBe("We'll send your confirmation and proof to nimali@example.test.");
    expect(screen.queryByText(/WhatsApp to/)).toBeNull();
  });

  it("places the order with the cart, choices and current terms, then follows the server", async () => {
    const createOrder = placed();
    const { user } = await atPaymentStep({ createOrder });
    expect(screen.queryByLabelText("Cash on delivery", { exact: false })).toBeNull();
    await user.click(screen.getByLabelText("Bank transfer", { exact: false }));
    await user.click(screen.getByLabelText(CURRENT_TERMS.text));
    await user.click(screen.getByRole("button", { name: /^Place order/ }));
    const [input] = vi.mocked(createOrder).mock.calls[0] ?? [];
    expect(input).toMatchObject({
      paymentMethod: "bank", termsVersion: CURRENT_TERMS.version, acceptTerms: true, contactName: "Nimali Perera", phone: "0771234567",
      items: [{ productId: line().productId, photoUploadIds: ["11111111-1111-4111-8111-111111111111"], qty: 1 }],
    });
    expect(input).not.toHaveProperty("totalCents");
    expect(navigation.router.push).toHaveBeenCalledWith("/checkout/success?order=SL2052");
  });

  it("disables the button while the order is being placed", async () => {
    let release: () => void = () => undefined;
    const createOrder: CreateOrder = vi.fn(() => new Promise<ActionResult<CreateOrderResultDto>>((resolve) => { release = () => resolve({ ok: false, error: { code: "INTERNAL", message: "Something went wrong on our side. Please try again." } }); }));
    const { user } = await atPaymentStep({ createOrder });
    await user.click(screen.getByLabelText(CURRENT_TERMS.text));
    await user.click(screen.getByRole("button", { name: /^Pay now/ }));
    expect((screen.getByRole("button", { name: "Placing your order…" }) as HTMLButtonElement).disabled).toBe(true);
    release();
    expect(await screen.findByText("Something went wrong on our side. Please try again.")).toBeTruthy();
    expect((screen.getByRole("button", { name: /^Pay now/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("maps a server field error back to its input on the delivery step", async () => {
    const createOrder: CreateOrder = vi.fn(async () => ({ ok: false as const, error: { code: "VALIDATION" as const, message: "Some details are missing or invalid.", fieldErrors: { phone: ["Enter a Sri Lankan mobile number, e.g. 077 123 4567."] } } }));
    const { user } = await atPaymentStep({ createOrder });
    await user.click(screen.getByLabelText(CURRENT_TERMS.text));
    await user.click(screen.getByRole("button", { name: /^Pay now/ }));
    const phone = await screen.findByLabelText(/^Mobile number/);
    expect(phone.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(phone.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Enter a Sri Lankan mobile number, e.g. 077 123 4567.");
  });

  it("keeps the same idempotency key when the customer retries", async () => {
    const createOrder: CreateOrder = vi.fn(async () => ({ ok: false as const, error: { code: "INTERNAL" as const, message: "Something went wrong on our side. Please try again." } }));
    const { user } = await atPaymentStep({ createOrder });
    await user.click(screen.getByLabelText(CURRENT_TERMS.text));
    await user.click(screen.getByRole("button", { name: /^Pay now/ }));
    await screen.findByText("Something went wrong on our side. Please try again.");
    await user.click(screen.getByRole("button", { name: /^Pay now/ }));
    const keys = vi.mocked(createOrder).mock.calls.map(([input]) => input.idempotencyKey);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("places several items as one order, each item with its own options, photos and text", async () => {
    const photo = (uploadId: string) => [{ name: `${uploadId}.jpg`, url: "blob:test/x", uploadId, lowResolution: false }];
    const glass = line({ key: "item-1", frameTypeId: "ft-glass", frameTypeName: "Glass", frameTypeCents: 50_000, photos: photo("22222222-2222-4222-8222-222222222222"), personalisation: { names: "Amma & Thaththa" } });
    const teak = line({ key: "item-2", frameTypeId: "ft-teak", frameTypeName: "Teak", frameTypeCents: 100_000, photos: photo("33333333-3333-4333-8333-333333333333"), personalisation: { names: "Nimali & Kasun" }, instructions: "Black and white" });
    const print = line({ key: "item-3", productId: "00000000-0000-4000-8000-000000000009", name: "Sage Print", kind: "wall_art", photoSlots: 0, photos: [], qty: 2 });
    const { user, props } = renderCheckout({ paymentMethods: ["bank"] }, [glass, teak, print]);

    // Each item is listed on its own, with its frame type.
    expect(await screen.findAllByText(/Matte Black · Glass/)).not.toHaveLength(0);
    expect(screen.getAllByText(/Matte Black · Teak/)).not.toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Continue to delivery" }));
    await user.click(await screen.findByRole("button", { name: "Continue to payment" }));
    await screen.findByRole("heading", { name: "Payment" });
    await user.click(screen.getByLabelText(CURRENT_TERMS.text));
    await user.click(screen.getByRole("button", { name: /^Place order/ }));

    expect(props.createOrder).toHaveBeenCalledTimes(1);
    const [input] = vi.mocked(props.createOrder).mock.calls[0] ?? [];
    expect(input?.items.map((i) => [i.frameTypeId, i.qty, i.photoUploadIds, i.personalisation, i.instructions])).toEqual([
      ["ft-glass", 1, ["22222222-2222-4222-8222-222222222222"], { names: "Amma & Thaththa" }, ""],
      ["ft-teak", 1, ["33333333-3333-4333-8333-333333333333"], { names: "Nimali & Kasun" }, "Black and white"],
      [null, 2, [], {}, ""],
    ]);
  });

  it("offers only bank transfer while card payments are off, and places the order with it", async () => {
    const { user, props } = await atPaymentStep({ paymentMethods: ["bank"] });
    expect(screen.queryByLabelText("Credit / Debit card", { exact: false })).toBeNull();
    expect(screen.getByLabelText("Bank transfer", { exact: false })).toBeTruthy();
    await user.click(screen.getByLabelText(CURRENT_TERMS.text));
    await user.click(screen.getByRole("button", { name: /^Place order/ }));
    expect(props.createOrder).toHaveBeenCalledWith(expect.objectContaining({ paymentMethod: "bank" }));
  });

  it("explains and blocks the order when no payment method is available", async () => {
    const { user } = await atPaymentStep({ paymentMethods: [] });
    expect(screen.getByRole("alert").textContent).toContain("can't take payments online");
    await user.click(screen.getByLabelText(CURRENT_TERMS.text));
    expect((screen.getByRole("button", { name: /^Place order/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("posts PayHere's form for a card payment", async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => undefined);
    const createOrder: CreateOrder = vi.fn(async () => ({ ok: true as const, data: { orderNumber: "SL2052", method: "card" as const, next: { type: "payhere" as const, url: "https://sandbox.payhere.lk/pay/checkout", fields: { order_id: "SL2052-1", hash: "ABC" } } } }));
    const { user } = await atPaymentStep({ createOrder });
    await user.click(screen.getByLabelText(CURRENT_TERMS.text));
    await user.click(screen.getByRole("button", { name: /^Pay now/ }));
    await vi.waitFor(() => expect(submit).toHaveBeenCalled());
    const form = document.querySelector<HTMLFormElement>('form[action="https://sandbox.payhere.lk/pay/checkout"]');
    expect(form?.method.toLowerCase()).toBe("post");
    expect(form?.querySelector<HTMLInputElement>('input[name="order_id"]')?.value).toBe("SL2052-1");
  });

  describe("order summary prices", () => {
    const seed = [line({ sizePriceCents: 500_000, qty: 2 })];
    const total = (): string => screen.getByText("Total").parentElement?.querySelector("dd")?.textContent ?? "";

    it("asks the server to price exactly the cart lines", async () => {
      const getQuote = fakeGetQuote(seed);
      renderCheckout({ getQuote }, seed);
      await screen.findByText("Total");
      expect(getQuote).toHaveBeenCalledWith({ items: [{ productId: seed[0]?.productId, sizeId: seed[0]?.sizeId, colourId: seed[0]?.colourId, frameTypeId: null, qty: 2 }], addOnCodes: [] });
    });

    it("shows the server's total when it differs from the display price", async () => {
      const getQuote = fakeGetQuote(seed, (q) => ({ ...q, subtotalCents: 900_000, shippingCents: 40_000, totalCents: 940_000 }));
      renderCheckout({ getQuote }, seed);
      await vi.waitFor(() => expect(total()).toBe(`LKR${formatLkr(940_000)}`));
    });

    it("shows the display price until the server answers", () => {
      renderCheckout({}, seed);
      expect(total()).toBe(`LKR${formatLkr(1_000_000 + 40_000)}`);
    });

    it("explains when the server can't price the cart", async () => {
      const getQuote = vi.fn(async () => ({ ok: false as const, error: { code: "VALIDATION" as const, message: "Some items in your cart have changed. Please review them." } }));
      renderCheckout({ getQuote }, seed);
      expect((await screen.findByRole("alert")).textContent).toContain("Some items in your cart have changed.");
    });
  });
});
