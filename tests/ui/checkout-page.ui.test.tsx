import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CheckoutFlow } from "@/features/checkout";
import { checkoutOptions } from "./catalog-fixtures";
import { imageFile, renderWithCart } from "./helpers";

async function withSampleCart() {
  const user = userEvent.setup();
  renderWithCart(<CheckoutFlow options={checkoutOptions()} />);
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
});
