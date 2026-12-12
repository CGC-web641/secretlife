import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CartDrawer, FREE_DELIVERY } from "@/features/cart";
import { formatLkr } from "@/shared/format";
import { cartLines, line, renderWithCart } from "./helpers";

async function openDrawer(seed = [line()]) {
  const user = userEvent.setup();
  const view = renderWithCart(<CartDrawer />, seed);
  await user.click(screen.getByRole("button", { name: "probe: open cart" }));
  return { user, ...view };
}

describe("CartDrawer", () => {
  it("increases and decreases the quantity of a line", async () => {
    const { user, container } = await openDrawer();
    const name = "Classic Personalised Photo Frame";

    await user.click(screen.getByRole("button", { name: `Increase quantity of ${name}` }));
    expect(cartLines(container)[0]?.qty).toBe(2);

    await user.click(screen.getByRole("button", { name: `Decrease quantity of ${name}` }));
    expect(cartLines(container)[0]?.qty).toBe(1);
  });

  it("removes a line and shows the empty state", async () => {
    const { user, container } = await openDrawer();

    await user.click(screen.getByRole("button", { name: "Remove Classic Personalised Photo Frame" }));

    expect(cartLines(container)).toHaveLength(0);
    expect(screen.getByText("Your cart is empty.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Checkout/ })).toBeNull();
  });

  it("tells the shopper how far they are from free delivery", async () => {
    await openDrawer([line({ unitPriceCents: 349_000, qty: 1 })]);

    expect(screen.getByText(/away from free delivery/).textContent).toBe(`You are ${formatLkr(FREE_DELIVERY - 349_000)} away from free delivery`);
    expect(screen.getByRole("progressbar", { name: "Progress towards free delivery" }).getAttribute("aria-valuenow")).toBe("349000");
  });

  it("says free delivery is unlocked once the subtotal reaches the threshold", async () => {
    await openDrawer([line({ unitPriceCents: FREE_DELIVERY, qty: 1 })]);
    expect(screen.getByText("You've unlocked free delivery")).toBeTruthy();
  });

  it("links to checkout with the subtotal", async () => {
    await openDrawer([line({ unitPriceCents: 349_000, qty: 2 })]);

    const link = screen.getByRole("link", { name: `Checkout · ${formatLkr(698_000)}` });
    expect(link.getAttribute("href")).toBe("/checkout");
  });
});
