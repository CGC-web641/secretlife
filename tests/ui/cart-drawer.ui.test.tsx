import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CartDrawer } from "@/features/cart";
import { formatLkr } from "@/shared/format";
import { cartLines, line, renderWithCart } from "./helpers";

const DELIVERY = { feeCents: 40_000, freeThresholdCents: 1_200_000 };
const FREE_DELIVERY = DELIVERY.freeThresholdCents;

async function openDrawer(seed = [line()], delivery = DELIVERY) {
  const user = userEvent.setup();
  const view = renderWithCart(<CartDrawer delivery={delivery} />, seed);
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
    await openDrawer([line({ sizePriceCents: 349_000, qty: 1 })]);

    expect(screen.getByText(/away from free delivery/).textContent).toBe(`You are ${formatLkr(FREE_DELIVERY - 349_000)} away from free delivery`);
    expect(screen.getByRole("progressbar", { name: "Progress towards free delivery" }).getAttribute("aria-valuenow")).toBe("349000");
  });

  it("says free delivery is unlocked once the subtotal reaches the threshold", async () => {
    await openDrawer([line({ sizePriceCents: FREE_DELIVERY, qty: 1 })]);
    expect(screen.getByText("You've unlocked free delivery")).toBeTruthy();
  });

  it("uses the live free-delivery threshold it is given", async () => {
    await openDrawer([line({ sizePriceCents: 349_000, qty: 1 })], { feeCents: 50_000, freeThresholdCents: 500_000 });
    expect(screen.getByText(/away from free delivery/).textContent).toBe(`You are ${formatLkr(151_000)} away from free delivery`);
  });

  it("prices lines with the colour surcharge and discount, like the server engine", async () => {
    await openDrawer([line({ sizePriceCents: 4_990, colourSurchargeCents: 0, discountPct: 15, qty: 2 })]);
    expect(screen.getByText(formatLkr(4_242))).toBeTruthy();
    expect(screen.getByRole("link", { name: `Checkout · ${formatLkr(8_484)}` })).toBeTruthy();
  });

  it("stops the quantity at 10", async () => {
    const { user, container } = await openDrawer([line({ qty: 10 })]);
    const more = screen.getByRole("button", { name: "Increase quantity of Classic Personalised Photo Frame" });
    expect(more.hasAttribute("disabled")).toBe(true);
    await user.click(more);
    expect(cartLines(container)[0]?.qty).toBe(10);
  });

  it("links to checkout with the subtotal", async () => {
    await openDrawer([line({ sizePriceCents: 349_000, qty: 2 })]);

    const link = screen.getByRole("link", { name: `Checkout · ${formatLkr(698_000)}` });
    expect(link.getAttribute("href")).toBe("/checkout");
  });
});
