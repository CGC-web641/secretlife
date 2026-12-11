import "server-only";
import { z } from "zod";
import { PASSWORD_MAX_LENGTH } from "@/server/modules/identity-shared";
import { SRI_LANKA_DISTRICTS } from "@/shared/districts";

// Inputs for every customer action, validated at the edge with `.strict()` (unknown keys are
// rejected). Password strength is checked in the services, where the email is known; here
// passwords are only bounded so hashing can't be used to burn CPU.

const email = z.email("Enter a valid email address.").max(254).transform((value) => value.trim().toLowerCase());
const anyPassword = z.string().min(1, "Enter your password.").max(PASSWORD_MAX_LENGTH * 4);
const newPassword = z.string().min(1, "Choose a password.").max(PASSWORD_MAX_LENGTH * 4);
const fullName = z.string().trim().min(2, "Enter at least 2 characters.").max(80, "Use at most 80 characters.");
const code = z.string().trim().regex(/^[0-9]{3}[ -]?[0-9]{3}$/, "Enter the 6-digit code.");
/** HTML checkboxes send "on" when ticked and nothing when not. */
const checkbox = z.literal("on").optional().transform((value) => value === "on");

/** "" from an empty optional field becomes null. */
function optionalText(max: number, message: string) {
  return z.string().trim().max(max, message).optional().transform((value) => (value ? value : null));
}

export const AddressInput = z
  .object({
    label: z.string().trim().min(1, "Give this address a name, e.g. Home.").max(30, "Use at most 30 characters.").default("Home"),
    recipientName: fullName,
    line1: z.string().trim().min(3, "Enter the street address.").max(120, "Use at most 120 characters."),
    line2: optionalText(120, "Use at most 120 characters."),
    city: z.string().trim().min(2, "Enter the city or town.").max(60, "Use at most 60 characters."),
    district: z.enum(SRI_LANKA_DISTRICTS, "Choose a district."),
    postalCode: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value ? value : null))
      .pipe(z.string().regex(/^[0-9]{5}$/, "Postal codes have 5 digits.").nullable()),
    makeDefault: checkbox,
  })
  .strict();

const passwordsMatch = (path: string, a: string, b: string, ctx: z.RefinementCtx): void => {
  if (a !== b) ctx.addIssue({ code: "custom", path: [path], message: "The passwords don't match." });
};

export const RegisterInput = z
  .object({
    fullName,
    email,
    password: newPassword,
    line1: AddressInput.shape.line1,
    line2: AddressInput.shape.line2,
    city: AddressInput.shape.city,
    district: AddressInput.shape.district,
    postalCode: AddressInput.shape.postalCode,
    acceptTerms: z.literal("on", "Please agree to the Terms and Privacy Policy to create an account."),
    marketing: checkbox,
    turnstileToken: z.string().max(2048).optional(),
  })
  .strict();

export const LoginInput = z.object({ email, password: anyPassword }).strict();
export const OtpCodeInput = z.object({ code }).strict();
export const EmailInput = z.object({ email }).strict();
export const ResetPasswordInput = z
  .object({ code, password: newPassword, confirmPassword: z.string().max(PASSWORD_MAX_LENGTH * 4) })
  .strict()
  .superRefine((v, ctx) => passwordsMatch("confirmPassword", v.password, v.confirmPassword, ctx));
export const UpdateNameInput = z.object({ fullName }).strict();
export const EmailChangeInput = z.object({ newEmail: email, password: anyPassword }).strict();
export const ConfirmEmailChangeInput = z.object({ newEmail: email, code }).strict();
export const ChangePasswordInput = z
  .object({ currentPassword: anyPassword, newPassword, confirmPassword: z.string().max(PASSWORD_MAX_LENGTH * 4) })
  .strict()
  .superRefine((v, ctx) => passwordsMatch("confirmPassword", v.newPassword, v.confirmPassword, ctx));
export const AddressIdInput = z.object({ addressId: z.uuid() }).strict();
export const UpdateAddressInput = AddressInput.extend({ addressId: z.uuid() }).strict();
export const SessionIdInput = z.object({ sessionId: z.uuid() }).strict();
export const MarketingConsentInput = z.object({ consent: z.enum(["on", "off"]) }).strict();
export const DeleteAccountInput = z
  .object({
    password: anyPassword,
    confirmation: z.string().trim().refine((value) => value === "DELETE", "Type DELETE to confirm."),
  })
  .strict();
export const EmptyInput = z.object({}).strict();

export type RegisterInput = z.output<typeof RegisterInput>;
export type LoginInput = z.output<typeof LoginInput>;
export type ResetPasswordInput = z.output<typeof ResetPasswordInput>;
export type AddressInput = z.output<typeof AddressInput>;
export type UpdateAddressInput = z.output<typeof UpdateAddressInput>;
export type EmailChangeInput = z.output<typeof EmailChangeInput>;
export type ConfirmEmailChangeInput = z.output<typeof ConfirmEmailChangeInput>;
export type ChangePasswordInput = z.output<typeof ChangePasswordInput>;
export type DeleteAccountInput = z.output<typeof DeleteAccountInput>;

/** The signed-in customer, as pages and the header show them. */
export interface CustomerIdentityDto {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly verified: boolean;
}

export interface CustomerProfileDto extends CustomerIdentityDto {
  readonly marketingConsent: boolean;
  readonly memberSince: string;
}

export interface AddressDto {
  readonly id: string;
  readonly label: string;
  readonly recipientName: string;
  readonly line1: string;
  readonly line2: string | null;
  readonly city: string;
  readonly district: string;
  readonly postalCode: string | null;
  readonly isDefault: boolean;
}

export interface CustomerSessionDto {
  readonly id: string;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly userAgent: string | null;
  readonly current: boolean;
}
