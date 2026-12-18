import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { LoginForm } from "@/features/customer-auth";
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

const api = { render: vi.fn(() => "widget-1"), reset: vi.fn(), remove: vi.fn() };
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
