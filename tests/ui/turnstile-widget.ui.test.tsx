import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { LoginForm } from "@/features/customer-auth";
import { NewsletterForm } from "@/features/newsletter";
import type { ActionState } from "@/shared/action-result";

// Prompt 17: the Turnstile widget on the sign-in, sign-up and reset forms.

// Boundary: next/script would load Cloudflare's script; here it reports "ready" at once.
vi.mock("next/script", () => ({
  default: function Script(props: { src: string; nonce?: string; onReady?: () => void }) {
    const { onReady } = props;
    useEffect(() => onReady?.(), [onReady]);
    return <script data-src={props.src} nonce={props.nonce} />;
  },
}));

const api = { render: vi.fn((_box: HTMLElement, _options: Readonly<Record<string, unknown>>) => "widget-1"), reset: vi.fn(), remove: vi.fn() };
const CONFIG = { siteKey: "0x4AAAAAAAsitekey", nonce: "abc123" } as const;

beforeEach(() => {
  (window as unknown as { turnstile: typeof api }).turnstile = api;
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("TurnstileWidget", () => {
  it("renders nothing when Turnstile isn't configured", () => {
    const { container } = render(<TurnstileWidget config={null} />);
    expect(container.innerHTML).toBe("");
    expect(api.render).not.toHaveBeenCalled();
  });

  it("loads the script with the page nonce and renders the widget with our field name", () => {
    const { container } = render(<TurnstileWidget config={CONFIG} />);
    const script = container.querySelector("script");
    expect(script?.getAttribute("data-src")).toBe("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit");
    expect(script?.getAttribute("nonce")).toBe("abc123");
    expect(api.render).toHaveBeenCalledWith(screen.getByTestId("turnstile"), expect.objectContaining({ sitekey: CONFIG.siteKey, "response-field-name": "cf-turnstile-response" }));
  });

  it("removes the widget when unmounted", () => {
    render(<TurnstileWidget config={CONFIG} />).unmount();
    expect(api.remove).toHaveBeenCalledWith("widget-1");
  });

  it("resets the widget after each submit (tokens are single-use)", async () => {
    const user = userEvent.setup();
    const action = vi.fn(async (): Promise<ActionState> => ({ ok: false, error: { code: "HUMAN_CHECK_FAILED", message: "Try again." } }));
    render(<LoginForm action={action} returnTo="/account" humanCheck={CONFIG} />);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("alert");
    await waitFor(() => expect(api.reset).toHaveBeenCalledWith("widget-1"));
  });
});

describe("footer newsletter form", () => {
  const refused = async (): Promise<ActionState> => ({ ok: false, error: { code: "RATE_LIMITED", message: "Too many requests." } });
  const setup = () => {
    const subscribe = vi.fn((_state: ActionState, _data: FormData) => refused());
    const loadCheck = vi.fn(async () => ({ ok: true as const, data: { siteKey: CONFIG.siteKey, nonce: undefined } }));
    const { container } = render(<NewsletterForm subscribe={subscribe} loadCheck={loadCheck} />);
    return { user: userEvent.setup(), subscribe, loadCheck, container, email: screen.getByLabelText<HTMLInputElement>("Email address") };
  };
  /** Cloudflare calls back once the visitor has passed (or the check broke). */
  const turnstileCalls = (name: "callback" | "error-callback") => act(() => { (api.render.mock.calls.at(-1)?.[1][name] as () => void)(); });

  it("loads nothing from Cloudflare until someone uses the form, then only once", async () => {
    const { user, loadCheck, container, email } = setup();
    expect(loadCheck).not.toHaveBeenCalled();
    expect(container.querySelector("script")).toBeNull();
    await user.click(email);
    await screen.findByTestId("turnstile");
    await user.tab();
    expect(loadCheck).toHaveBeenCalledOnce();
  });

  it("holds an early submit until the check passes, and needs a new check for the next try", async () => {
    const { user, subscribe, email } = setup();
    await user.type(email, "nethmi@example.test{Enter}");
    expect(await screen.findByRole("button", { name: "Checking…" })).toBeTruthy();
    expect(subscribe).not.toHaveBeenCalled();
    turnstileCalls("callback");
    expect(await screen.findByText("Too many requests.")).toBeTruthy();
    expect(subscribe).toHaveBeenCalledOnce();
    expect(email.value).toBe("nethmi@example.test"); // Kept for another try.
    await user.click(screen.getByRole("button", { name: /Subscribe/ }));
    expect(subscribe).toHaveBeenCalledOnce();
    turnstileCalls("callback");
    await waitFor(() => expect(subscribe).toHaveBeenCalledTimes(2));
  });

  it("says so when the check can't load, without sending", async () => {
    const { user, subscribe, email } = setup();
    await user.type(email, "nethmi@example.test{Enter}");
    await screen.findByTestId("turnstile");
    turnstileCalls("error-callback");
    expect(await screen.findByText(/security check couldn't load/)).toBeTruthy();
    expect(subscribe).not.toHaveBeenCalled();
  });
});
