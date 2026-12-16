"use server";
import {
  AcceptInviteInput,
  EmptyInput,
  LoginInput,
  PasswordResetRequestInput,
  RecoveryCodeInput,
  ResetPasswordInput,
  TotpCodeInput,
} from "@/server/modules/auth";
import { ADMIN_LOGIN_PATH, performAction, redirectOnSuccess } from "@/server/http/next-admin";
import type { ActionState } from "@/shared/action-result";

// Sign-in actions. They are public by design (`auth: "public"`): each one is protected by the
// password, a session cookie or a link token instead, and the services rate limit them.

const STEP_PATH = { totp: "/admin/2fa", enrol_totp: "/admin/2fa/setup" } as const;

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performAction({
    name: "admin.login", notifies: true, schema: LoginInput, auth: "public",
    handler: async ({ container, rc, cookie }, input) => {
      const { sessionToken, next } = await container.auth.login.login(rc, input);
      cookie.set(sessionToken);
      return { next };
    },
  }, formData);
  return redirectOnSuccess(result, (data) => STEP_PATH[data.next]);
}

export async function verifyTotpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performAction({
    name: "admin.mfa.totp", schema: TotpCodeInput, auth: "public",
    handler: async ({ container, rc, cookie }, input) => {
      cookie.set(await container.auth.mfa.verifyTotp(rc, cookie.get(), input.code));
    },
  }, formData);
  return redirectOnSuccess(result, "/admin");
}

export async function verifyRecoveryCodeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performAction({
    name: "admin.mfa.recovery", schema: RecoveryCodeInput, auth: "public",
    handler: async ({ container, rc, cookie }, input) => {
      cookie.set(await container.auth.mfa.verifyRecoveryCode(rc, cookie.get(), input.code));
    },
  }, formData);
  return redirectOnSuccess(result, "/admin");
}

/** Returns the recovery codes to show once; no redirect, the page shows them next. */
export async function confirmEnrolmentAction(
  _prev: ActionState<{ recoveryCodes: readonly string[] }>,
  formData: FormData,
): Promise<ActionState<{ recoveryCodes: readonly string[] }>> {
  return performAction({
    name: "admin.mfa.enrol", schema: TotpCodeInput, auth: "public",
    handler: async ({ container, rc, cookie }, input) => {
      const { sessionToken, recoveryCodes } = await container.auth.mfa.confirmTotpEnrolment(rc, cookie.get(), input.code);
      cookie.set(sessionToken);
      return { recoveryCodes };
    },
  }, formData);
}

export async function acceptInviteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performAction({
    name: "admin.invite.accept", schema: AcceptInviteInput, auth: "public",
    handler: async ({ container, rc, cookie }, input) => {
      const { sessionToken } = await container.auth.onboarding.acceptInvite(rc, input);
      cookie.set(sessionToken);
    },
  }, formData);
  return redirectOnSuccess(result, STEP_PATH.enrol_totp);
}

export async function requestPasswordResetAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return performAction({
    name: "admin.password.reset_request", notifies: true, schema: PasswordResetRequestInput, auth: "public",
    handler: ({ container, rc }, input) => container.auth.onboarding.requestPasswordReset(rc, input.email),
  }, formData);
}

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performAction({
    name: "admin.password.reset", schema: ResetPasswordInput, auth: "public",
    handler: ({ container, rc }, input) => container.auth.onboarding.resetPassword(rc, input),
  }, formData);
  return redirectOnSuccess(result, `${ADMIN_LOGIN_PATH}?reset=1`);
}

/** Ends this browser's session (full or password-only) and clears the cookie. */
export async function logoutAction(): Promise<void> {
  const result = await performAction({
    name: "admin.logout", schema: EmptyInput, auth: "public",
    handler: async ({ container, rc, cookie }) => {
      await container.auth.sessions.logout(rc, cookie.get());
      cookie.clear();
    },
  }, {});
  redirectOnSuccess(result, ADMIN_LOGIN_PATH);
}
