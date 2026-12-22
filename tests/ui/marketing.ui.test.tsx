import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CampaignsArea, type CampaignActions } from "@/features/marketing";
import { NewsletterForm, NewsletterLink } from "@/features/newsletter";
import type { CampaignDto, MarketingOverviewDto } from "@/shared/schemas/marketing";

const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data });
const fail = (message: string) => Promise.resolve({ ok: false as const, error: { code: "CONFLICT" as const, message } });
const CAMPAIGN: CampaignDto = { id: "00000000-0000-4000-8000-000000000001", kind: "special_offers", subject: "Season sale", recipients: 120, sent: 40, createdAt: "2026-12-20T04:30:00.000Z", stopped: false };
const OVERVIEW: MarketingOverviewDto = { audience: 120, subscribers: 100, dailyLimit: 50, campaigns: [CAMPAIGN] };
const actions = () => ({
  test: vi.fn<CampaignActions["test"]>(() => ok(undefined)),
  send: vi.fn<CampaignActions["send"]>(({ id, content }) => ok({ ...CAMPAIGN, id, subject: content.subject, sent: 0 })),
  stop: vi.fn<CampaignActions["stop"]>(() => ok({ ...CAMPAIGN, stopped: true })),
});
const area = (a: CampaignActions, overview = OVERVIEW) => render(<CampaignsArea overview={overview} library={[]} imageUpload={null} actions={a} />);

/** Turnstile is off without keys; tests/ui/turnstile-widget.ui.test.tsx covers it on. */
const noCheck = () => ok(null);

describe("footer newsletter form", () => {
  it("submits the address and asks to confirm by email", async () => {
    const user = userEvent.setup();
    const subscribe = vi.fn((_state: unknown, _data: FormData) => ok(undefined));
    render(<NewsletterForm subscribe={subscribe} loadCheck={noCheck} />);
    await user.type(screen.getByLabelText("Email address"), "nethmi@example.test");
    await user.click(screen.getByRole("button", { name: /Subscribe/ }));
    expect(await screen.findByText(/Check your inbox/)).toBeTruthy();
    expect(subscribe.mock.calls[0]?.[1].get("email")).toBe("nethmi@example.test");
  });

  it("shows the server's refusal", async () => {
    const user = userEvent.setup();
    render(<NewsletterForm subscribe={() => fail("Too many requests.")} loadCheck={noCheck} />);
    await user.type(screen.getByLabelText("Email address"), "nethmi@example.test");
    await user.click(screen.getByRole("button", { name: /Subscribe/ }));
    expect((await screen.findByText("Too many requests.")).getAttribute("role")).toBe("alert");
  });
});

describe("newsletter link page", () => {
  it.each([[true, "Done."], [false, /isn't valid any more/]] as const)("acts only when the button is pressed (done: %s)", async (done, message) => {
    const user = userEvent.setup();
    const action = vi.fn(() => ok({ done }));
    render(<NewsletterLink heading="Unsubscribe" text="Text" button="Unsubscribe" done="Done." action={action} />);
    expect(action).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Unsubscribe" }));
    expect(await screen.findByText(message)).toBeTruthy();
  });
});

describe("Admin → Emails", () => {
  it("asks before sending to everyone, then shows the campaign", async () => {
    const user = userEvent.setup();
    const a = actions();
    area(a);
    await user.click(screen.getByRole("radio", { name: "New arrivals" }));
    await user.type(screen.getByLabelText("Message"), "Fresh frames.");
    await user.click(screen.getByRole("button", { name: "Send to subscribers" }));
    expect(a.send).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Confirm sending" }).textContent).toContain("about 3 days");
    await user.click(screen.getByRole("button", { name: "Yes, send it" }));
    expect(await screen.findByText("On its way to 120 people.")).toBeTruthy();
    expect(a.send.mock.calls[0]?.[0].content).toMatchObject({ kind: "new_arrivals", subject: "New arrivals at Secret Life", body: "Fresh frames." });
    expect(screen.getByText("0 of 120 sent")).toBeTruthy();
  });

  it("marks missing fields instead of sending", async () => {
    const user = userEvent.setup();
    const a = actions();
    area(a);
    await user.click(screen.getByRole("button", { name: "Send me a test" }));
    expect(screen.getByText("Enter a message.")).toBeTruthy();
    expect(a.test).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Message"), "Hello");
    await user.click(screen.getByRole("button", { name: "Send me a test" }));
    expect(await screen.findByText(/Sent to your own email address/)).toBeTruthy();
  });

  it("stops a campaign that is still going out", async () => {
    const user = userEvent.setup();
    area(actions());
    await user.click(screen.getByRole("button", { name: "Stop sending Season sale" }));
    expect(await screen.findByText("40 of 120 sent · stopped")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Stop sending/ })).toBeNull();
  });

  it("can't send while nobody has subscribed", () => {
    area(actions(), { ...OVERVIEW, audience: 0, subscribers: 0, campaigns: [] });
    expect((screen.getByRole("button", { name: "Send to subscribers" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
