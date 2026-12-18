import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginForm, RegisterForm, ResendCode, VerifyEmailForm } from "@/features/customer-auth";
import type { ActionState } from "@/shared/action-result";

// Prompt 03B: the customer sign-in forms. Actions are stand-ins returning what the server would.

const fails = (message: string, fieldErrors?: Record<string, string[]>) =>
  vi.fn(async (): Promise<ActionState> => ({ ok: false, error: { code: "VALIDATION", message, ...(fieldErrors ? { fieldErrors } : {}) } }));

afterEach(() => {
  vi.useRealTimers();
});

describe("login form", () => {
  it("labels every field and carries the checked returnTo", () => {
    const { container } = render(<LoginForm action={fails("x")} returnTo="/checkout" />);
    expect(screen.getByLabelText("Email").getAttribute("autocomplete")).toBe("email");
    expect(screen.getByLabelText("Password").getAttribute("type")).toBe("password");
    expect(container.querySelector('input[name="returnTo"]')?.getAttribute("value")).toBe("/checkout");
  });

  it("shows and hides the password", async () => {
    const user = userEvent.setup();
    render(<LoginForm action={fails("x")} returnTo="/account" />);
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password").getAttribute("type")).toBe("text");
    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(screen.getByLabelText("Password").getAttribute("type")).toBe("password");
  });

  it("announces the error summary", async () => {
    const user = userEvent.setup();
    render(<LoginForm action={fails("That email and password don't match.")} returnTo="/account" />);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That email and password don't match.");
  });

  it("can be filled and sent with the keyboard only", async () => {
    const user = userEvent.setup();
    const action = fails("nope");
    render(<LoginForm action={action} returnTo="/account" />);
    await user.keyboard("nimali@example.test");
    await user.tab();
    await user.keyboard("a-long-pass-phrase");
    await user.keyboard("{Enter}");
    await screen.findByText("nope");
    expect(action).toHaveBeenCalledTimes(1);
  });
});

describe("register form", () => {
  it("links field errors to their inputs", async () => {
    const user = userEvent.setup();
    render(<RegisterForm action={fails("Please check the form.", { email: ["Enter a valid email address."] })} returnTo="/account" marketingText="Send me offers." />);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    // Wait for the action's result to render: the field itself exists before the submit settles.
    await screen.findByText("Enter a valid email address.");
    const email = screen.getByLabelText("Email");
    expect(email.getAttribute("aria-invalid")).toBe("true");
    const describedBy = email.getAttribute("aria-describedby") ?? "";
    expect(describedBy.split(" ").map((id) => document.getElementById(id)?.textContent).join(" ")).toContain("Enter a valid email address.");
  });

  it("has an unticked marketing box separate from the required terms box", () => {
    render(<RegisterForm action={fails("x")} returnTo="/account" marketingText="Send me offers." />);
    const marketing = screen.getByRole("checkbox", { name: "Send me offers." }) as HTMLInputElement;
    const terms = screen.getByRole("checkbox", { name: /I agree to the Terms of Sale/ }) as HTMLInputElement;
    expect(marketing.checked).toBe(false);
    expect(marketing.required).toBe(false);
    expect(terms.checked).toBe(false);
    expect(terms.required).toBe(true);
  });
});

describe("code screen", () => {
  it("uses one numeric field with one-time-code autofill", () => {
    render(<VerifyEmailForm action={fails("x")} returnTo="/account" />);
    const code = screen.getByLabelText("6-digit code");
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(code.getAttribute("inputmode")).toBe("numeric");
    expect(code.getAttribute("autocomplete")).toBe("one-time-code");
    expect(code.getAttribute("maxlength")).toBe("7");
  });

  it("counts down before a new code can be sent", () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T10:00:00Z") });
    const action = vi.fn(async (): Promise<ActionState<{ resendAvailableAt: string }>> => ({ ok: true, data: { resendAvailableAt: "2026-12-10T10:01:00Z" } }));
    render(<ResendCode action={action} initialAvailableAt="2026-12-10T10:00:45Z" />);
    const button = screen.getByRole("button");
    expect(button.textContent).toBe("Send a new code in 45s");
    expect((button as HTMLButtonElement).disabled).toBe(true);
    act(() => { vi.advanceTimersByTime(44_000); });
    expect(button.textContent).toBe("Send a new code in 1s");
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(button.textContent).toBe("Send a new code");
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });
});
