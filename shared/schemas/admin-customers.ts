import { z } from "zod";

// Admin → Customers (prompt 13, customer accounts amendment). Owner only. Client-safe.

export const CUSTOMER_STATUSES = ["active", "disabled", "deleted"] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

export const AdminCustomerSearchInput = z.strictObject({
  /** Part of a name or an email address. */
  q: optional(z.string().trim().max(100)),
  status: optional(z.enum(CUSTOMER_STATUSES)),
  cursor: optional(z.string().max(200)),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminCustomerSearchInput = z.input<typeof AdminCustomerSearchInput>;

export const AdminCustomerIdInput = z.strictObject({ customerId: z.uuid() });
export type AdminCustomerIdInput = z.input<typeof AdminCustomerIdInput>;

/** Banning (disabling) an account needs the owner's reason; unbanning clears it. */
export const SetCustomerDisabledInput = z
  .strictObject({
    customerId: z.uuid(),
    disabled: z.boolean(),
    reason: optional(z.string().trim().min(3, "Give a reason of at least 3 characters.").max(300, "Keep the reason under 300 characters.")),
  })
  .refine((v) => !v.disabled || v.reason !== undefined, { message: "Say why you're banning this customer.", path: ["reason"] });
export type SetCustomerDisabledInput = z.input<typeof SetCustomerDisabledInput>;

/** Erasing an account on the customer's verified request; the owner types DELETE to confirm. */
export const AdminDeleteCustomerInput = z.strictObject({
  customerId: z.uuid(),
  confirm: z.literal("DELETE", "Type DELETE to confirm."),
});
export type AdminDeleteCustomerInput = z.input<typeof AdminDeleteCustomerInput>;

export interface AdminCustomerRowDto {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly status: CustomerStatus;
  /** The owner's reason while the account is banned (disabled), else null. */
  readonly banReason: string | null;
  readonly verified: boolean;
  /** ISO timestamps. */
  readonly createdAt: string;
  readonly lastLoginAt: string | null;
}

export interface AdminCustomerPageDto {
  readonly items: readonly AdminCustomerRowDto[];
  readonly nextCursor: string | null;
}

export interface AdminCustomerOrderDto {
  readonly number: string;
  readonly stage: string;
  readonly paymentStatus: string;
  readonly paymentMethod: string;
  readonly totalCents: number;
  readonly placedAt: string;
}

export interface AdminCustomerDetailDto extends AdminCustomerRowDto {
  readonly termsVersion: string;
  readonly termsAcceptedAt: string;
  readonly privacyVersion: string;
  readonly marketingConsent: boolean;
  readonly addresses: readonly { readonly label: string | null; readonly city: string; readonly district: string; readonly isDefault: boolean }[];
  readonly consents: readonly { readonly purpose: string; readonly version: string; readonly grantedAt: string; readonly withdrawnAt: string | null }[];
  /** Newest first, at most 50. */
  readonly orders: readonly AdminCustomerOrderDto[];
}
