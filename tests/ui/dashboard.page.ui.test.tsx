import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DashboardView } from "@/features/dashboard";
import type { DashboardOverviewDto } from "@/shared/schemas/dashboard";
import { ORDER_STAGES, type OrderStage } from "@/shared/schemas/orders";

const PIPELINE = Object.fromEntries(ORDER_STAGES.map((s, i) => [s, i + 1])) as Record<OrderStage, number>;

const BASE: DashboardOverviewDto = {
  period: { range: "7d", from: "2026-12-10", to: "2026-12-16", previousFrom: "2026-12-03", previousTo: "2026-12-09", days: 7 },
  today: "2026-12-16",
  generatedAt: "2026-12-16T06:00:00.000Z",
  revenue: null,
  paidOrders: null,
  averageOrderCents: null,
  salesByDay: null,
  paymentMix: null,
  conversion: null,
  customers: null,
  topProducts: [{ productId: "p1", name: "Classic Frame", quantity: 4, revenueCents: null }],
  pipeline: PIPELINE,
  shippedThisPeriod: 3,
  deadlines: [{ orderId: "o1", number: "SL2051", customerName: "Nimali Perera", occasion: "Birthday", stage: "designing", neededBy: "2026-12-20", daysLeft: 4 }],
  latestUploads: [],
};

const OWNER: DashboardOverviewDto = {
  ...BASE,
  revenue: { current: 1_250_000, previous: 1_000_000, changePct: 25 },
  paidOrders: { current: 12, previous: 10, changePct: 20 },
  averageOrderCents: 104_166,
  salesByDay: ["10", "11", "12", "13", "14", "15", "16"].map((d, i) => ({ date: `2026-12-${d}`, cents: i === 2 ? 0 : 150_000 + i * 1000 })),
  paymentMix: [{ method: "card", orders: 9, sharePct: 75 }, { method: "bank", orders: 3, sharePct: 25 }],
  conversion: { cardCreated: 12, cardPaid: 9, expired: 2 },
  customers: { signups: 8, verifiedRatePct: 87.5, repeatSharePct: 20 },
  topProducts: [{ productId: "p1", name: "Classic Frame", quantity: 4, revenueCents: 1_396_000 }],
};

const FINANCIAL_LABELS = ["Revenue (net of refunds)", "Paid orders", "Average order", "New sign-ups", "Repeat customers"];

describe("Admin dashboard", () => {
  it("renders the KPI cards with values and the change against the previous period", () => {
    render(<DashboardView data={OWNER} />);
    for (const label of FINANCIAL_LABELS) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText("Orders to design")).toBeTruthy();
    expect(screen.getByText("Shipped this period")).toBeTruthy();
    expect(screen.getByText("▲ 25% vs previous 7 days")).toBeTruthy();
    expect(screen.getByText("87.5% verified their email")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Payments" })).toBeTruthy();
  });

  it("hides every financial card and the sales chart in the designer view", () => {
    render(<DashboardView data={BASE} />);
    for (const label of FINANCIAL_LABELS) expect(screen.queryByText(label)).toBeNull();
    expect(screen.queryByRole("heading", { name: "Sales by day" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Payments" })).toBeNull();
    expect(screen.queryByText(/Rs|LKR/)).toBeNull();
    expect(screen.getByText("Orders to design")).toBeTruthy();
    expect(screen.getByRole("link", { name: "#SL2051" })).toBeTruthy();
  });

  it("gives the sales chart an accessible label and a table with the same figures", async () => {
    render(<DashboardView data={OWNER} />);
    const chart = screen.getByRole("img", { name: /Net sales per day from Dec 10 to Dec 16/ });
    expect(chart).toBeTruthy();

    await userEvent.click(screen.getByText("Show as table"));
    const table = screen.getByRole("table", { name: "Net sales by day" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(7);
    expect(within(rows[0] as HTMLElement).getByRole("rowheader").textContent).toBe("Dec 10");
  });

  it("shows the Security tiles when the counters are passed", () => {
    render(<DashboardView data={BASE} security={{ rateLimited24h: 1234, otpSentLastHour: 7 }} />);
    const section = screen.getByRole("region", { name: "Security" });
    expect(section.textContent).toContain("Requests rate-limited1234");
    expect(section.textContent).toContain("Codes emailed7");
  });

  it("marks the selected period in the range picker", () => {
    render(<DashboardView data={OWNER} />);
    const nav = screen.getByRole("navigation", { name: "Reporting period" });
    expect(within(nav).getByRole("link", { name: "Last 7 days" }).getAttribute("aria-current")).toBe("page");
  });
});
