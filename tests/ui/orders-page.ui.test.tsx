import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CONFLICT_TEXT, OrdersBoard, type OrderActionSet } from "@/features/orders";
import type { ActionResult } from "@/shared/action-result";
import { ORDER_STAGES, PRODUCTION_STEPS, type OrderCardDto, type OrderListDto, type OrderStage, type StaffOrderDto } from "@/shared/schemas/orders";

const ID = "00000000-0000-4000-8000-000000000001";
const ok = <T,>(data: T): Promise<ActionResult<T>> => Promise.resolve({ ok: true, data });
const fail = (code: "CONFLICT" | "FORBIDDEN", message: string) => Promise.resolve({ ok: false as const, error: { code, message } });

function card(overrides: Partial<OrderCardDto> = {}): OrderCardDto {
  return {
    id: ID, number: "SL2051", stage: "new", createdAt: "2026-12-09T04:30:00.000Z", neededBy: "2026-12-12", occasion: "Birthday",
    paymentMethod: "card", paymentStatus: "paid", totalCents: 419_000, customerName: "Nethmi Perera", city: "Nugegoda",
    itemCount: 1, photoCount: 2, needsReview: false, personalDataMasked: false, allowedNextStages: ["designing", "cancelled"], ...overrides,
  };
}

function page(items: OrderCardDto[], counts: Partial<Record<OrderStage, number>> = {}): OrderListDto {
  const all = Object.fromEntries(ORDER_STAGES.map((s) => [s, counts[s] ?? 0])) as Record<OrderStage, number>;
  return { items, nextCursor: null, counts: all, today: "2026-12-10" };
}

function detail(c: OrderCardDto, overrides: Partial<StaffOrderDto> = {}): StaffOrderDto {
  return {
    ...c,
    customer: { name: c.customerName, email: "nethmi@example.com", phone: "+94771234567" },
    shipping: { address: "45/2, Temple Road", apartment: null, city: c.city, district: "Colombo", postalCode: "10250" },
    items: [{ id: "item-1", productName: "Classic Frame", kind: "personalised", sizeLabel: "A4", sizeDims: "8×12 in", colourName: "Black", frameTypeName: null, qty: 1, unitPriceCents: 399_000, personalisation: {}, instructions: null,
      photos: [1, 2].map((slot) => ({ uploadId: `00000000-0000-4000-8000-00000000010${slot}`, slot, thumbUrl: `https://files.example/thumb-${slot}.webp`, fileName: `${c.number}_item1_photo${slot}.jpg` })) }],
    bankSlips: null, addOns: [], giftMessage: null, proofChannel: "whatsapp",
    payment: { subtotalCents: 399_000, addonsCents: 0, shippingCents: 20_000, discountCents: 0, totalCents: c.totalCents },
    productionChecks: PRODUCTION_STEPS.map((step) => ({ step, done: false, doneAt: null })),
    shipment: null, cancelledReason: null, timeline: [], couriers: ["Koombiyo", "Domex"], ...overrides,
  };
}

function fakeActions(order: StaffOrderDto, overrides: Partial<OrderActionSet> = {}): OrderActionSet {
  const moved = { orderId: order.id, number: order.number, stage: "designing" as const };
  return {
    list: vi.fn(({ stage }) => ok(page(stage === order.stage ? [order] : [], { [order.stage]: 1 }))),
    get: vi.fn(() => ok(order)),
    startDesign: vi.fn(() => ok(moved)),
    recordChanges: vi.fn(() => ok(moved)),
    recordApproval: vi.fn(() => ok({ ...moved, stage: "production" as const })),
    toggleCheck: vi.fn(({ step, done }) => ok({ orderId: order.id, step, done })),
    markReady: vi.fn(() => ok({ ...moved, stage: "ready_to_ship" as const })),
    ship: vi.fn(() => ok({ ...moved, stage: "shipped" as const })),
    cancel: vi.fn(() => ok({ ...moved, stage: "cancelled" as const, refundSuggested: true })),
    addNote: vi.fn(({ text }) => ok({ id: "note-1", type: "note", at: "2026-12-10T05:00:00.000Z", actorType: "admin", text })),
    photos: vi.fn(() => ok({ files: [] })),
    mediaUrl: vi.fn(() => ok({ url: "https://files.example/original.jpg", expiresAt: null })),
    exportCsv: vi.fn(() => ok({ fileName: "x.csv", csv: "", rows: 0 })),
    ...overrides,
  };
}

const tab = (label: RegExp) => within(screen.getByRole("group", { name: "Order stage" })).getByRole("button", { name: label });

function renderBoard(order: StaffOrderDto, actions = fakeActions(order), counts: Partial<Record<OrderStage, number>> = { [order.stage]: 1 }) {
  render(<OrdersBoard initialStage={order.stage} initial={page([order], counts)} actions={actions} />);
  return actions;
}

async function openOrder(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Open order/ }));
  await screen.findByText("Classic Frame");
}

describe("Admin orders board", () => {
  it("shows the server's count on every stage tab, the unpaid and cancelled ones included", () => {
    renderBoard(detail(card()), undefined, { new: 2, designing: 1, proof_sent: 3, production: 0, shipped: 7, awaiting_payment: 4, cancelled: 1 });
    expect(tab(/^New · Photos received/).textContent).toMatch(/2$/);
    expect(tab(/^Awaiting approval/).textContent).toMatch(/3$/);
    expect(tab(/^Shipped/).textContent).toMatch(/7$/);
    expect(tab(/^Awaiting payment/).textContent).toMatch(/4$/);
    expect(tab(/^Cancelled/).textContent).toMatch(/1$/);
  });

  it("loads a stage from the server when its tab is chosen, and searches with the query", async () => {
    const user = userEvent.setup();
    const actions = renderBoard(detail(card()));
    expect(screen.getByRole("heading", { name: "#SL2051" })).toBeTruthy();
    await user.click(tab(/^In design/));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "#SL2051" })).toBeNull());
    expect(tab(/^In design/).getAttribute("aria-pressed")).toBe("true");
    expect(actions.list).toHaveBeenLastCalledWith({ stage: "designing" });

    await user.type(screen.getByRole("searchbox", { name: "Search orders" }), "071 234 5678{Enter}");
    expect(actions.list).toHaveBeenLastCalledWith({ stage: "designing", q: "071 234 5678" });
  });

  it("lists each item of a multi-item order on its own, numbered, with its own options and photos", async () => {
    const user = userEvent.setup();
    const base = detail(card());
    const [first] = base.items;
    if (!first) throw new Error("fixture has no item");
    const second = { ...first, id: "item-2", frameTypeName: "Teak", personalisation: { names: "Nimali & Kasun" },
      photos: [{ uploadId: "00000000-0000-4000-8000-000000000201", slot: 1, thumbUrl: null, fileName: `${base.number}_item2_photo1.jpg` }] };
    renderBoard({ ...base, items: [{ ...first, frameTypeName: "Glass" }, second] });
    await user.click(screen.getByRole("button", { name: /Open order/ }));

    expect(await screen.findByText("Item 1 of 2")).toBeTruthy();
    expect(screen.getByText("Item 2 of 2")).toBeTruthy();
    expect(screen.getAllByText("Classic Frame")).toHaveLength(2);
    expect(screen.getByText(/Black · Glass · Qty 1/)).toBeTruthy();
    expect(screen.getByText(/Black · Teak · Qty 1/)).toBeTruthy();
    expect(screen.getByText("“Nimali & Kasun”")).toBeTruthy();
    expect(screen.getByText("Customer photos (1)")).toBeTruthy();
    expect(screen.getByText("Customer photos (2)")).toBeTruthy();
  });

  it("shows only the buttons for the stages this person may move the order to", async () => {
    const user = userEvent.setup();
    renderBoard(detail(card({ stage: "proof_sent", allowedNextStages: ["designing", "production"] })));
    await openOrder(user);
    expect(screen.getByRole("button", { name: "Customer approved" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Changes requested" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
  });

  it("offers Cancel to the owner and says a paid order needs a refund", async () => {
    const user = userEvent.setup();
    const actions = renderBoard(detail(card()));
    await openOrder(user);
    await user.click(screen.getByRole("button", { name: "Cancel order" }));
    await user.type(screen.getByRole("textbox", { name: "Reason" }), "Customer asked to cancel");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel order" }));
    expect(actions.cancel).toHaveBeenCalledWith({ orderId: ID, reason: "Customer asked to cancel" });
    expect((await screen.findByRole("status")).textContent).toContain("refund it from the payment panel");
  });

  it("marks an order ready after a confirmation that says the customer is emailed", async () => {
    const user = userEvent.setup();
    const actions = renderBoard(detail(card({ allowedNextStages: ["designing", "ready_to_ship"] })));
    await openOrder(user);
    await user.click(screen.getByRole("button", { name: "Ready to ship" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/handed to our courier within the next 2–3 days/)).toBeTruthy();
    expect(actions.markReady).not.toHaveBeenCalled();
    await user.click(dialog.getByRole("button", { name: "Mark as ready" }));
    expect(actions.markReady).toHaveBeenCalledWith({ orderId: ID });
  });

  it("keeps Mark as shipped disabled until every production step is ticked", async () => {
    const user = userEvent.setup();
    const actions = renderBoard(detail(card({ stage: "production", allowedNextStages: ["shipped", "cancelled"] })));
    await openOrder(user);
    const ship = () => screen.getByRole("button", { name: "Mark as shipped" });
    expect(ship()).toHaveProperty("disabled", true);
    expect(screen.getByText("Tick every step to finish the order (0/4 done).")).toBeTruthy();
    for (const step of ["Printed", "Framed", "Quality checked"]) await user.click(screen.getByRole("checkbox", { name: step }));
    expect(ship()).toHaveProperty("disabled", true);
    await user.click(screen.getByRole("checkbox", { name: "Packed" }));
    await waitFor(() => expect(ship()).toHaveProperty("disabled", false));
    expect(actions.toggleCheck).toHaveBeenCalledTimes(4);

    await user.click(ship());
    await user.type(screen.getByRole("textbox", { name: "Tracking / waybill number" }), "kb55120934");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Mark as shipped" }));
    expect(actions.ship).toHaveBeenCalledWith({ orderId: ID, courier: "Koombiyo", tracking: "kb55120934", notifyCustomer: true });
  });

  it("asks for a refresh when someone else moved the order first", async () => {
    const user = userEvent.setup();
    const order = detail(card());
    const actions = renderBoard(order, fakeActions(order, { startDesign: vi.fn(() => fail("CONFLICT", "Order was updated by someone else, refresh")) }));
    await openOrder(user);
    await user.click(screen.getByRole("button", { name: "Start design" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(CONFLICT_TEXT);
    await user.click(within(alert).getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(screen.queryByText(CONFLICT_TEXT)).toBeNull());
    expect(actions.list).toHaveBeenCalledWith({ stage: "new" });
  });

  it("shows a bank-transfer order's slip and opens it full screen", async () => {
    const user = userEvent.setup();
    const order = detail(card({ stage: "awaiting_payment", paymentMethod: "bank", paymentStatus: "pending" }), {
      bankSlips: [{ uploadId: "00000000-0000-4000-8000-000000000201", sentAt: "2026-12-10T04:00:00.000Z", thumbUrl: "https://files.example/slip-thumb.webp" }],
    });
    const actions = renderBoard(order);
    await openOrder(user);
    await user.click(within(screen.getByRole("region", { name: "Payment slip" })).getByRole("button", { name: /View slip/ }));
    expect(actions.mediaUrl).toHaveBeenCalledWith({ uploadId: "00000000-0000-4000-8000-000000000201", variant: "original" });
    expect((await screen.findByRole("dialog", { name: "Payment slip SL2051_slip.jpg" })).querySelector("img")?.getAttribute("src")).toBe("https://files.example/original.jpg");
  });

  it("says when a bank-transfer customer hasn't sent a slip", async () => {
    const user = userEvent.setup();
    renderBoard(detail(card({ paymentMethod: "bank" }), { bankSlips: [] }));
    await openOrder(user);
    expect(screen.getByRole("region", { name: "Payment slip" }).textContent).toContain("hasn't sent a slip yet");
  });

  it("shows no slip panel on a card order", async () => {
    const user = userEvent.setup();
    renderBoard(detail(card()));
    await openOrder(user);
    expect(screen.queryByRole("region", { name: "Payment slip" })).toBeNull();
  });

  it("hides contact details on a masked order", async () => {
    const user = userEvent.setup();
    const masked = card({ stage: "shipped", customerName: "Nethmi P.", personalDataMasked: true, allowedNextStages: [] });
    renderBoard(detail(masked, { customer: { name: "Nethmi P.", email: "Hidden", phone: "•••• 67" }, shipping: { address: "Hidden", apartment: null, city: "Nugegoda", district: "Colombo", postalCode: null } }));
    await openOrder(user);
    expect(screen.getByText(/Contact details are hidden/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy shipping address" })).toBeNull();
  });

  it("adds an internal note to the timeline", async () => {
    const user = userEvent.setup();
    const actions = renderBoard(detail(card()));
    await openOrder(user);
    await user.type(screen.getByRole("textbox", { name: "Internal note" }), "Use the warmer frame");
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect(actions.addNote).toHaveBeenCalledWith({ orderId: ID, text: "Use the warmer frame" });
    expect(await screen.findByText("Use the warmer frame")).toBeTruthy();
  });
});
