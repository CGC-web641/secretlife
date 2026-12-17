"use server";
import { redirect } from "next/navigation";
import { EmailInput, EmptyInput, LoginInput, OtpCodeInput, RegisterInput, ResetPasswordInput } from "@/server/modules/customers";
import { pendingCookie, performCustomerAction, takeReturnTo } from "@/server/http/next-customer";
import { loginPath, VERIFY_EMAIL_PATH } from "@/server/http/customer-gate";
import type { ActionState } from "@/shared/action-result";

// Customer sign-in actions. Public by design (`auth: "public"`): each is protected by the
// password, the emailed code or the encrypted pending ticket, and the services rate limit them.
// `returnTo` travels as a hidden field, is taken out before the strict schema and is checked
// against the allowlist (`safeReturnTo`) before any redirect.

const verifyPath = (returnTo: string) => `${VERIFY_EMAIL_PATH}?returnTo=${encodeURIComponent(returnTo)}`;

export async function registerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const returnTo = takeReturnTo(formData);
  const result = await performCustomerAction({
    // @public: sign-up (Turnstile; same answer for new and existing emails)
    name: "customer.register", edge: "auth", human: true, schema: RegisterInput, auth: "public",
    handler: async ({ container, rc }, input) => {
      const { pendingTicket } = await container.customers.registration.register(rc, input);
      (await pendingCookie()).set(pendingTicket);
    },
  }, formData);
  if (result.ok) redirect(verifyPath(returnTo));
  return result;
}

export async function verifyEmailAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const returnTo = takeReturnTo(formData);
  const result = await performCustomerAction({
    // @public: needs the sealed pending ticket and the emailed code
    name: "customer.verify_email", edge: "auth", schema: OtpCodeInput, auth: "public",
    handler: async ({ container, rc, cookie }, input) => {
      const pending = await pendingCookie();
      const { sessionToken } = await container.customers.registration.verifyEmail(rc, pending.get(), input.code);
      cookie.set(sessionToken);
      pending.clear();
    },
  }, formData);
  if (result.ok) redirect(returnTo);
  return result;
}

/** Returns when the next code may be requested, for the countdown. */
export async function resendVerifyCodeAction(_prev: ActionState<{ resendAvailableAt: string }>, formData: FormData): Promise<ActionState<{ resendAvailableAt: string }>> {
  return performCustomerAction({
    // @public: needs the sealed pending ticket (Turnstile; 60 s cooldown)
    name: "customer.verify_email.resend", edge: "auth", human: true, schema: EmptyInput, auth: "public",
    handler: async ({ container, rc }) => {
      const pending = await pendingCookie();
      const { pendingTicket, resendAvailableAt } = await container.customers.registration.resendCode(rc, pending.get(), "verify_email");
      pending.set(pendingTicket);
      return { resendAvailableAt };
    },
  }, formData);
}

export async function resendResetCodeAction(_prev: ActionState<{ resendAvailableAt: string }>, formData: FormData): Promise<ActionState<{ resendAvailableAt: string }>> {
  return performCustomerAction({
    // @public: needs the sealed pending ticket (Turnstile; 60 s cooldown)
    name: "customer.password.resend", edge: "auth", human: true, schema: EmptyInput, auth: "public",
    handler: async ({ container, rc }) => {
      const pending = await pendingCookie();
      const { pendingTicket, resendAvailableAt } = await container.customers.registration.resendCode(rc, pending.get(), "reset_password");
      pending.set(pendingTicket);
      return { resendAvailableAt };
    },
  }, formData);
}

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const returnTo = takeReturnTo(formData);
  const result = await performCustomerAction({
    // @public: sign-in (Turnstile; same message for every failure)
    name: "customer.login", edge: "auth", human: true, schema: LoginInput, auth: "public",
    handler: async ({ container, rc, cookie }, input) => {
      const outcome = await container.customers.auth.login(rc, input);
      if (outcome.next === "session") {
        cookie.set(outcome.sessionToken);
        return returnTo;
      }
      (await pendingCookie()).set(outcome.pendingTicket);
      return verifyPath(returnTo);
    },
  }, formData);
  if (result.ok) redirect(result.data);
  return result;
}

export async function requestPasswordResetAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    // @public: forgot password (Turnstile; same answer whether or not the account exists)
    name: "customer.password.reset_request", edge: "auth", human: true, schema: EmailInput, auth: "public",
    handler: async ({ container, rc }, input) => {
      const { pendingTicket } = await container.customers.auth.requestPasswordReset(rc, input.email);
      (await pendingCookie()).set(pendingTicket);
    },
  }, formData);
  if (result.ok) redirect("/reset-password");
  return result;
}

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    // @public: needs the sealed pending ticket and the emailed code
    name: "customer.password.reset", edge: "auth", notifies: true, schema: ResetPasswordInput, auth: "public",
    handler: async ({ container, rc, cookie }, input) => {
      const pending = await pendingCookie();
      const { sessionToken } = await container.customers.auth.resetPassword(rc, pending.get(), input);
      cookie.set(sessionToken);
      pending.clear();
    },
  }, formData);
  if (result.ok) redirect("/account");
  return result;
}

/** Ends this browser's session and clears the cookie. Idempotent. */
export async function customerLogoutAction(): Promise<void> {
  const result = await performCustomerAction({
    // @public: ends the current browser session only (idempotent)
    name: "customer.logout", schema: EmptyInput, auth: "public",
    handler: async ({ container, rc, cookie }) => {
      await container.customers.auth.logout(rc, cookie.get());
      cookie.clear();
    },
  }, {});
  if (result.ok) redirect(loginPath("/account"));
}
