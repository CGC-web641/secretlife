import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OrderDetail, needsBankSlip, type OrderDetailView, type ProofLinkView, type RefundsView } from "@/features/customer-account";

// Prompt 10: the customer's order portal (/account/orders/[number]).

function order(overrides: Partial<OrderDetailView> = {}): OrderDetailView {
  return {
    number: "SL2051", placedAt: "2026-12-09T04:30:00.000Z", stage: "shipped", paymentMethod: "card", paymentStatus: "paid", totalCents: 419_000, itemCount: 1,
    items: [{ productName: "Classic Frame", sizeLabel: "A4", colourName: "Black", frameTypeName: null, qty: 1, unitPriceCents: 399_000, personalisation: { Names: "Nimal & Kumari" },
      photos: [{ slot: 1, thumbUrl: "https://files.example/thumb-1.webp" }, { slot: 2, thumbUrl: null }] }],
    timeline: [
      { type: "order.created", at: "2026-12-09T04:30:00.000Z" },
      { type: "proof.sent", at: "2026-12-10T04:30:00.000Z" },
      { type: "order.shipped", at: "2026-12-12T04:30:00.000Z" },
    ],
    payment: { subtotalCents: 399_000, addonsCents: 0, shippingCents: 20_000, discountCents: 0, totalCents: 419_000 },
    shipment: { courier: "Koombiyo", tracking: "KB123456", shippedAt: "2026-12-12T04:30:00.000Z", trackingUrl: "https://koombiyo.example/track?no=KB123456" },
    delivery: { name: "Nethmi Perera", phone: "•••• 5678", address: "45/2••••••••••••", apartment: null, city: "Nugegoda", district: "Colombo", postalCode: "10250" },
    ...overrides,
  };
}

const NO_REFUNDS: RefundsView = { refundedCents: 0, refunds: [] };

function setup(o: OrderDetailView = order(), proof: ProofLinkView | null = null, refunds: RefundsView = NO_REFUNDS) {
  render(<OrderDetail order={o} whatsappUrl="https://wa.me/94770000000" proof={proof} refunds={refunds} receiptHref={`/account/orders/${o.number}/receipt`} />);
}

describe("order portal", () => {
  it("shows a customer-friendly timeline", () => {
    setup(order({ timeline: [...order().timeline, { type: "order.something_internal", at: "2026-12-12T05:00:00.000Z" }] }));
    const timeline = within(screen.getByRole("region", { name: "Timeline" }));
    expect(timeline.getByText("Order placed")).toBeTruthy();
    expect(timeline.getByText("Proof sent to you")).toBeTruthy();
    expect(timeline.getByText("Shipped")).toBeTruthy();
    // Anything unknown gets a neutral label, never the raw event type.
    expect(timeline.getByText("Order updated")).toBeTruthy();
    expect(screen.queryByText(/order\.something_internal/)).toBeNull();
  });

  it("links to the courier's tracking page", () => {
    setup();
    const link = screen.getByRole("link", { name: "Track with Koombiyo" });
    expect(link.getAttribute("href")).toBe("https://koombiyo.example/track?no=KB123456");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(screen.getByText("KB123456")).toBeTruthy();
  });

  it("shows the tracking number without a link when the courier has no template", () => {
    setup(order({ shipment: { courier: "Domex", tracking: "DX1", shippedAt: "2026-12-12T04:30:00.000Z", trackingUrl: null } }));
    expect(screen.getByText("DX1")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Track with/ })).toBeNull();
  });

  it("asks for a decision while a proof waits, and links to it", () => {
    setup(order({ stage: "proof_sent", shipment: null }), { href: "/account/orders/SL2051/proof", waiting: true, version: 2 });
    expect(screen.getByText(/Version 2 of your design is ready/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Review your proof" }).getAttribute("href")).toBe("/account/orders/SL2051/proof");
  });

  it("shows items, personalisation and photo thumbnails", () => {
    setup();
    expect(screen.getByText(/1 × Classic Frame/)).toBeTruthy();
    expect(screen.getByText("Names: Nimal & Kumari")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Your photo 1" })).toBeTruthy();
    expect(screen.getByText("Photo 2")).toBeTruthy();
  });

  it("lists refunds and links to the receipt", () => {
    setup(order(), null, { refundedCents: 50_000, refunds: [{ amountCents: 50_000, at: "2026-12-13T04:30:00.000Z" }] });
    expect(screen.getByText(/^Refunded/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Receipt" }).getAttribute("href")).toBe("/account/orders/SL2051/receipt");
  });

  it("shows only the masked delivery details", () => {
    setup();
    const address = screen.getByText(/Nethmi Perera/).closest("address");
    expect(address?.textContent).toContain("45/2••••");
    expect(address?.textContent).toContain("•••• 5678");
  });

  it("opens WhatsApp support with the order number filled in", () => {
    setup();
    const href = screen.getByRole("link", { name: "Message us on WhatsApp" }).getAttribute("href") ?? "";
    expect(href.startsWith("https://wa.me/94770000000?text=")).toBe(true);
    expect(decodeURIComponent(href.split("text=")[1] ?? "")).toContain("#SL2051");
  });

  it.each([
    [{ paymentMethod: "bank" as const, paymentStatus: "pending" }, true],
    [{ paymentMethod: "bank" as const, paymentStatus: "paid" }, false],
    [{ paymentMethod: "bank" as const, paymentStatus: "expired" }, false],
    [{ paymentMethod: "card" as const, paymentStatus: "pending" }, false],
  ])("bank-slip panel for %o: %s", (payment, shown) => {
    expect(needsBankSlip(payment)).toBe(shown);
  });
});
