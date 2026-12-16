import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MessageLog, NotificationSettingsForm, type MessageLogActions, type SaveNotificationSettings } from "@/features/notifications";
import type { MessageLogDto, MessageLogEntryDto } from "@/shared/schemas/notifications";

const COUNTS = { pending: 1, processing: 0, sent: 1, failed: 0, dead: 1 };

function entry(overrides: Partial<MessageLogEntryDto> = {}): MessageLogEntryDto {
  return {
    id: "11111111-1111-4111-8111-111111111111", type: "order.shipped", status: "sent", attempts: 0, orderNumber: "SL2051", lastError: null,
    createdAt: "2026-12-10T04:30:00.000Z", nextAttemptAt: "2026-12-10T04:30:00.000Z", sentAt: "2026-12-10T04:31:00.000Z", ...overrides,
  };
}

const DEAD = entry({ id: "22222222-2222-4222-8222-222222222222", type: "payment.failed", status: "dead", attempts: 6, orderNumber: "SL2052", lastError: "InternalError: provider down", sentAt: null });
const LOG: MessageLogDto = { items: [entry(), DEAD], nextBefore: null, counts: COUNTS };

function actions(overrides: Partial<MessageLogActions> = {}): MessageLogActions {
  return {
    list: vi.fn<MessageLogActions["list"]>(async () => ({ ok: true as const, data: LOG })),
    retry: vi.fn<MessageLogActions["retry"]>(async ({ id }) => ({ ok: true as const, data: { id } })),
    ...overrides,
  };
}

describe("MessageLog", () => {
  it("lists messages with their order, status and last error, and counts per status", () => {
    render(<MessageLog initial={LOG} actions={actions()} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[1]?.textContent).toContain("#SL2052");
    expect(rows[1]?.textContent).toContain("Gave up");
    expect(rows[1]?.textContent).toContain("InternalError: provider down");
    expect(screen.getByRole("button", { name: "Gave up · 1" })).toBeTruthy();
  });

  it("offers retry only on messages that gave up", () => {
    render(<MessageLog initial={LOG} actions={actions()} />);
    const retries = screen.getAllByRole("button", { name: /^Retry/ });
    expect(retries).toHaveLength(1);
    expect(retries[0]?.getAttribute("aria-label")).toBe("Retry payment.failed for order SL2052");
  });

  it("retries a dead message, shows it waiting again and says so", async () => {
    const a = actions();
    render(<MessageLog initial={LOG} actions={a} />);
    await userEvent.click(screen.getByRole("button", { name: /^Retry/ }));
    expect(a.retry).toHaveBeenCalledWith({ id: DEAD.id });
    expect((await screen.findByRole("status")).textContent).toContain("queued again");
    const row = screen.getAllByRole("row")[2];
    expect(row && within(row).getByText("Waiting")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Retry/ })).toBeNull();
  });

  it("shows a refused retry as an alert and keeps the row as it was", async () => {
    const a = actions({ retry: vi.fn<MessageLogActions["retry"]>(async () => ({ ok: false as const, error: { code: "CONFLICT" as const, message: "Only messages that gave up can be retried." } })) });
    render(<MessageLog initial={LOG} actions={a} />);
    await userEvent.click(screen.getByRole("button", { name: /^Retry/ }));
    expect((await screen.findByRole("alert")).textContent).toBe("Only messages that gave up can be retried.");
    expect(screen.getByRole("button", { name: /^Retry/ })).toBeTruthy();
  });

  it("filters by status and marks the chosen filter", async () => {
    const a = actions({ list: vi.fn<MessageLogActions["list"]>(async () => ({ ok: true as const, data: { items: [DEAD], nextBefore: null, counts: COUNTS } })) });
    render(<MessageLog initial={LOG} actions={a} />);
    await userEvent.click(screen.getByRole("button", { name: "Gave up · 1" }));
    expect(a.list).toHaveBeenCalledWith({ status: "dead" });
    expect(screen.getByRole("button", { name: "Gave up · 1" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByRole("row")).toHaveLength(2);
  });

  it("loads the next page after the cursor and appends it", async () => {
    const cursor = { createdAt: "2026-12-09T00:00:00.000Z", id: DEAD.id };
    const older = entry({ id: "33333333-3333-4333-8333-333333333333", type: "proof.sent", orderNumber: "SL2000" });
    const a = actions({ list: vi.fn<MessageLogActions["list"]>(async () => ({ ok: true as const, data: { items: [older], nextBefore: null, counts: COUNTS } })) });
    render(<MessageLog initial={{ ...LOG, nextBefore: cursor }} actions={a} />);
    await userEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(a.list).toHaveBeenCalledWith({ before: cursor });
    expect(screen.getAllByRole("row")).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("says so when there are no messages", () => {
    render(<MessageLog initial={{ items: [], nextBefore: null, counts: { ...COUNTS, pending: 0, sent: 0, dead: 0 } }} actions={actions()} />);
    expect(screen.getByText("No messages here.")).toBeTruthy();
  });
});

const SETTINGS = { supportEmail: "hello@secretlife.lk", whatsappNumber: "+94771234567", googleReviewUrl: null, quietHoursEnabled: true, freeRevisions: 2 };

describe("NotificationSettingsForm", () => {
  it("shows the saved values, with the WhatsApp number as staff type it", () => {
    render(<NotificationSettingsForm initial={SETTINGS} save={vi.fn()} />);
    expect((screen.getByLabelText("WhatsApp number") as HTMLInputElement).value).toBe("0771234567");
    expect((screen.getByLabelText("Google review link") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Quiet hours") as HTMLInputElement).checked).toBe(true);
  });

  it("saves the edited settings and confirms", async () => {
    const save = vi.fn<SaveNotificationSettings>(async () => ({ ok: true as const, data: { ...SETTINGS, quietHoursEnabled: false } }));
    render(<NotificationSettingsForm initial={SETTINGS} save={save} />);
    await userEvent.click(screen.getByLabelText("Quiet hours"));
    await userEvent.type(screen.getByLabelText("Google review link"), "https://g.page/r/x/review");
    await userEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect(save).toHaveBeenCalledWith({ supportEmail: "hello@secretlife.lk", whatsappNumber: "0771234567", googleReviewUrl: "https://g.page/r/x/review", quietHoursEnabled: false, freeRevisions: 2 });
    expect((await screen.findByRole("status")).textContent).toBe("Saved.");
  });

  it("shows the server's field errors next to the fields", async () => {
    const save = vi.fn<SaveNotificationSettings>(async () => ({ ok: false as const, error: { code: "VALIDATION" as const, message: "Some details are missing or invalid.", fieldErrors: { supportEmail: ["Enter a valid email address."] } } }));
    render(<NotificationSettingsForm initial={SETTINGS} save={save} />);
    await userEvent.click(screen.getByRole("button", { name: "Save settings" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Some details are missing or invalid.");
    const email = screen.getByLabelText("Support email");
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Enter a valid email address.")).toBeTruthy();
  });
});
