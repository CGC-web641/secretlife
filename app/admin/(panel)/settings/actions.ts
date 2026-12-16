"use server";
import { revalidatePath } from "next/cache";
import { ChangeRoleInput, EmptyInput, InviteInput, SessionIdInput, UserIdInput } from "@/server/modules/auth";
import { ADMIN_LOGIN_PATH, performAction, redirectOnSuccess } from "@/server/http/next-admin";
import type { ActionResult, ActionState } from "@/shared/action-result";
import { RunJobInput, type JobRunResultDto } from "@/shared/schemas/jobs";
import { NotificationSettingsInput, type NotificationSettingsDto } from "@/shared/schemas/notifications";

// Staff-only settings actions (`auth: "staff"`): an MFA-verified session is required before any
// work, and each service method checks the role again (owner-only for staff management).

const SECURITY_PATH = "/admin/settings/security";
const USERS_PATH = "/admin/settings/users";
const NOTIFICATIONS_PATH = "/admin/settings/notifications";

export async function revokeSessionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performAction({
    name: "admin.session.revoke", schema: SessionIdInput, auth: "staff",
    handler: ({ container, rc }, input) => container.auth.sessions.revokeSession(rc, input.sessionId),
  }, formData);
  if (result.ok) revalidatePath(SECURITY_PATH);
  return result;
}

export async function logoutAllAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performAction({
    name: "admin.logout_all", schema: EmptyInput, auth: "staff",
    handler: async ({ container, rc, cookie }) => {
      await container.auth.sessions.logoutAll(rc);
      cookie.clear();
    },
  }, formData);
  return redirectOnSuccess(result, ADMIN_LOGIN_PATH);
}

export async function inviteUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performAction({
    name: "admin.user.invite", notifies: true, schema: InviteInput, auth: "staff",
    handler: async ({ container, rc }, input) => {
      await container.auth.onboarding.inviteUser(rc, input);
    },
  }, formData);
  if (result.ok) revalidatePath(USERS_PATH);
  return result;
}

export async function changeRoleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performAction({
    name: "admin.user.change_role", schema: ChangeRoleInput, auth: "staff",
    handler: ({ container, rc }, input) => container.auth.directory.changeRole(rc, input),
  }, formData);
  if (result.ok) revalidatePath(USERS_PATH);
  return result;
}

export async function disableUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performAction({
    name: "admin.user.disable", schema: UserIdInput, auth: "staff",
    handler: ({ container, rc }, input) => container.auth.directory.disableUser(rc, input.userId),
  }, formData);
  if (result.ok) revalidatePath(USERS_PATH);
  return result;
}

/** Saves the support inbox, WhatsApp number, review link, quiet hours and free revisions. Owner only; audited. */
export async function updateNotificationSettingsAction(input: unknown): Promise<ActionResult<NotificationSettingsDto>> {
  const result = await performAction({
    name: "settings.notifications.update", schema: NotificationSettingsInput, auth: "staff",
    handler: ({ container, rc }, data) => container.settings.notifications.update(rc, data),
  }, input);
  if (result.ok) revalidatePath(NOTIFICATIONS_PATH);
  return result;
}

/** Runs a scheduled job now (prompt 12). Owner only; audited before the run. */
export async function runJobAction(input: unknown): Promise<ActionResult<JobRunResultDto>> {
  return performAction({
    name: "jobs.run_now", notifies: true, schema: RunJobInput, auth: "staff",
    handler: ({ container, rc }, data) => container.jobs.admin.runNow(rc, data),
  }, input);
}
