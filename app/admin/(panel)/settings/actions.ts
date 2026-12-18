"use server";
import { revalidatePath } from "next/cache";
import { ChangeRoleInput, EmptyInput, InviteInput, SessionIdInput, UserIdInput } from "@/server/modules/auth";
import { ADMIN_LOGIN_PATH, performAction, redirectOnSuccess } from "@/server/http/next-admin";
import type { ActionResult, ActionState } from "@/shared/action-result";
import { RunJobInput, type JobRunResultDto } from "@/shared/schemas/jobs";
import { AuditExportInput, type AuditExportDto } from "@/shared/schemas/audit";
import { UpdateSettingsSectionInput, type SettingsSaveResultDto } from "@/shared/schemas/settings";

// Staff-only settings actions (`auth: "staff"`): an MFA-verified session is required before any
// work, and each service method checks the role again (owner-only for staff management).

const SECURITY_PATH = "/admin/settings/security";
const USERS_PATH = "/admin/settings/users";
const SETTINGS_PATH = "/admin/settings";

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

/** Saves some or all keys of one settings section (prompt 13). Owner only; each change audited. */
export async function updateSettingsSectionAction(input: unknown): Promise<ActionResult<SettingsSaveResultDto>> {
  const result = await performAction({
    name: "settings.update_section", schema: UpdateSettingsSectionInput, auth: "staff",
    handler: ({ container, rc }, data) => container.settings.store.updateSection(rc, data),
  }, input);
  if (result.ok) revalidatePath(SETTINGS_PATH);
  return result;
}

/** A CSV of the audit log for a date range (prompt 13). Owner only; the export is audited. */
export async function exportAuditAction(input: unknown): Promise<ActionResult<AuditExportDto>> {
  return performAction({
    name: "audit.export", schema: AuditExportInput, auth: "staff",
    handler: ({ container, rc }, data) => container.audit.viewer.exportCsv(rc, data),
  }, input);
}

/** Runs a scheduled job now (prompt 12). Owner only; audited before the run. */
export async function runJobAction(input: unknown): Promise<ActionResult<JobRunResultDto>> {
  return performAction({
    name: "jobs.run_now", notifies: true, schema: RunJobInput, auth: "staff",
    handler: ({ container, rc }, data) => container.jobs.admin.runNow(rc, data),
  }, input);
}
