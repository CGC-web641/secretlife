import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CheckoutFlow } from "@/features/checkout";
import { checkoutOptions, fakeGetQuote, pendingQuote } from "./catalog-fixtures";
import { imageFile, line, renderWithCart } from "./helpers";
import { formatLkr } from "@/shared/format";

async function withSampleCart() {
  const user = userEvent.setup();
  renderWithCart(<CheckoutFlow options={checkoutOptions()} getQuote={pendingQuote()} />);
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

describe("Checkout page", () => {
  it("offers a sample cart when the cart is empty and loads it", async () => {
    await withSampleCart();

    expect(screen.getByRole("heading", { level: 1, name: "Your photos & personalisation" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Four-Photo Collage Frame" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Anniversary Names & Date Print" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sage Botanical Wall Art" })).toBeTruthy();
  });

  it("blocks Continue on step 1 while photos are missing", async () => {
    const user = await withSampleCart();

    await user.click(screen.getByRole("button", { name: "Continue to delivery" }));

    expect(screen.getByRole("alert").textContent).toContain("Please add 5 more photos to continue.");
    expect(screen.getByRole("heading", { level: 1, name: "Your photos & personalisation" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Contact" })).toBeNull();
  });

  it("moves to delivery once every photo is uploaded", async () => {
    const user = await withSampleCart();
    await uploadAllPhotos(user);

    await user.click(screen.getByRole("button", { name: "Continue to delivery" }));

    expect(screen.getByRole("heading", { name: "Contact" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Step 2: Delivery" }).getAttribute("aria-current")).toBe("step");
  });

  it("shows required-field errors on step 2 and stays there", async () => {
    const user = await withSampleCart();
    await uploadAllPhotos(user);
    await user.click(screen.getByRole("button", { name: "Continue to delivery" }));

    await user.click(screen.getByRole("button", { name: "Continue to payment" }));

    for (const label of [/^Email \*?$/, /^Mobile number/, /^First name/, /^Address/, /^City/]) {
      const input = screen.getByLabelText(label);
      expect(input.getAttribute("aria-invalid")).toBe("true");
      const errorId = input.getAttribute("aria-describedby") ?? "";
      expect(document.getElementById(errorId)?.textContent).toBe("Required");
    }
    expect(screen.getByLabelText(/^Last name/).getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByRole("heading", { name: "Contact" })).toBeTruthy();
  });

  describe("order summary prices", () => {
    const seed = [line({ sizePriceCents: 500_000, qty: 2 })];
    const total = (): string => screen.getByText("Total").parentElement?.querySelector("dd")?.textContent ?? "";

    it("asks the server to price exactly the cart lines", async () => {
      const getQuote = fakeGetQuote(seed);
      renderWithCart(<CheckoutFlow options={checkoutOptions()} getQuote={getQuote} />, seed);

      await screen.findByText("Total");
      expect(getQuote).toHaveBeenCalledWith({ items: [{ productId: seed[0]?.productId, sizeId: seed[0]?.sizeId, colourId: seed[0]?.colourId, qty: 2 }], addOnCodes: [] });
    });

    it("shows the server's total when it differs from the display price", async () => {
      const getQuote = fakeGetQuote(seed, (q) => ({ ...q, subtotalCents: 900_000, shippingCents: 40_000, totalCents: 940_000 }));
      renderWithCart(<CheckoutFlow options={checkoutOptions()} getQuote={getQuote} />, seed);

      await vi.waitFor(() => expect(total()).toBe(`LKR${formatLkr(940_000)}`));
    });

    it("shows the display price until the server answers", () => {
      renderWithCart(<CheckoutFlow options={checkoutOptions()} getQuote={pendingQuote()} />, seed);
      expect(total()).toBe(`LKR${formatLkr(1_000_000 + 40_000)}`);
    });

    it("explains when the server can't price the cart", async () => {
      const getQuote = vi.fn(async () => ({ ok: false as const, error: { code: "VALIDATION" as const, message: "Some items in your cart have changed. Please review them." } }));
      renderWithCart(<CheckoutFlow options={checkoutOptions()} getQuote={getQuote} />, seed);

      expect((await screen.findByRole("alert")).textContent).toContain("Some items in your cart have changed.");
    });
  });
});
