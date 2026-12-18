import "server-only";
import { z } from "zod";
import { PASSWORD_MAX_LENGTH } from "@/server/modules/identity-shared";

// Inputs for every auth action, validated at the edge with `.strict()` (unknown keys rejected).
// Password strength (length, common list, not the email) is checked in the service, where the
// email is known; here passwords are only bounded, so hashing can't be used to burn CPU.

const email = z.email("Enter a valid email address.").max(254).transform((value) => value.trim().toLowerCase());
const anyPassword = z.string().min(1, "Enter your password.").max(PASSWORD_MAX_LENGTH * 4);
const newPassword = z.string().min(1, "Choose a password.").max(PASSWORD_MAX_LENGTH * 4);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "This link isn't valid.");
const role = z.enum(["owner", "designer"]);
const name = z.string().trim().min(2, "Enter at least 2 characters.").max(80, "Use at most 80 characters.");

function withConfirmation<T extends { password: string; confirmPassword: string }>(value: T, ctx: z.RefinementCtx): void {
  if (value.password !== value.confirmPassword) {
    ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "The passwords don't match." });
  }
}

export const LoginInput = z.object({ email, password: anyPassword }).strict();
export const TotpCodeInput = z.object({ code: z.string().trim().regex(/^[0-9]{3} ?[0-9]{3}$/, "Enter the 6-digit code.") }).strict();
export const RecoveryCodeInput = z.object({ code: z.string().trim().min(16, "Enter a recovery code.").max(40) }).strict();
export const InviteInput = z.object({ email, name, role }).strict();
export const AcceptInviteInput = z
  .object({ token, password: newPassword, confirmPassword: z.string().max(PASSWORD_MAX_LENGTH * 4) })
  .strict()
  .superRefine(withConfirmation);
export const PasswordResetRequestInput = z.object({ email }).strict();
export const ResetPasswordInput = AcceptInviteInput;
export const ChangeRoleInput = z.object({ userId: z.uuid(), role }).strict();
export const UserIdInput = z.object({ userId: z.uuid() }).strict();
export const SessionIdInput = z.object({ sessionId: z.uuid() }).strict();
export const EmptyInput = z.object({}).strict();

export type LoginInput = z.output<typeof LoginInput>;
export type InviteInput = z.output<typeof InviteInput>;
export type AcceptInviteInput = z.output<typeof AcceptInviteInput>;
export type ResetPasswordInput = z.output<typeof ResetPasswordInput>;
export type ChangeRoleInput = z.output<typeof ChangeRoleInput>;

/** What the login screen does next. */
export type LoginNext = "totp" | "enrol_totp";

export interface AdminUserDto {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: "owner" | "designer";
  readonly status: "invited" | "active" | "disabled";
  readonly totpEnabled: boolean;
  readonly lastLoginAt: string | null;
}

export interface AdminSessionDto {
  readonly id: string;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly current: boolean;
}

/** The signed-in staff member, for the admin header. */
export interface AdminIdentityDto {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: "owner" | "designer";
}
