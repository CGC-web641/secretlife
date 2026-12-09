import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { OrdersBoard } from "@/app/admin/orders/OrdersBoard";

const tab = (label: RegExp) => within(screen.getByRole("group", { name: "Order stage" })).getByRole("button", { name: label });

describe("Admin orders board", () => {
  it("shows a count on every stage tab", () => {
    render(<OrdersBoard initialStage="new" />);

    expect(tab(/^New · Photos received/).textContent).toMatch(/2$/);
    expect(tab(/^In design/).textContent).toMatch(/1$/);
    expect(tab(/^Awaiting approval/).textContent).toMatch(/1$/);
    expect(tab(/^Printing & framing/).textContent).toMatch(/1$/);
    expect(tab(/^Shipped/).textContent).toMatch(/1$/);
  });

  it("switches tabs and shows that stage's orders", async () => {
    const user = userEvent.setup();
    render(<OrdersBoard initialStage="new" />);
    expect(screen.getByRole("heading", { name: "#SL2051" })).toBeTruthy();

    await user.click(tab(/^In design/));

    expect(tab(/^In design/).getAttribute("aria-pressed")).toBe("true");
    expect(tab(/^New · Photos received/).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("heading", { name: "#SL2049" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "#SL2051" })).toBeNull();
  });

  it("keeps Mark as shipped disabled until the production checklist is complete", async () => {
    const user = userEvent.setup();
    render(<OrdersBoard initialStage="production" />);
    const ship = () => screen.getByRole("button", { name: "Mark as shipped" });

    expect(ship()).toHaveProperty("disabled", true);
    expect(screen.getByText("Tick every step to ship (0/4 done).")).toBeTruthy();

    for (const step of ["Printed", "Framed", "Quality checked"]) {
      await user.click(screen.getByRole("checkbox", { name: step }));
    }
    expect(ship()).toHaveProperty("disabled", true);
    expect(screen.getByText("Tick every step to ship (3/4 done).")).toBeTruthy();

    await user.click(screen.getByRole("checkbox", { name: "Packed" }));

    expect(ship()).toHaveProperty("disabled", false);
    expect(screen.queryByText(/Tick every step to ship/)).toBeNull();
  });
});
