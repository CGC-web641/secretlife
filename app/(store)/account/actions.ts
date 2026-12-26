"use server";
import { INVALIDATES_DASHBOARD } from "@/shared/schemas/dashboard";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  AddressIdInput,
  AddressInput,
  ChangePasswordInput,
  ConfirmEmailChangeInput,
  DeleteAccountInput,
  EmailChangeInput,
  EmptyInput,
  MarketingConsentInput,
  SessionIdInput,
  UpdateAddressInput,
  UpdateNameInput,
} from "@/server/modules/customers";
import { performCustomerAction } from "@/server/http/next-customer";
import { loginPath } from "@/server/http/customer-gate";
import type { ActionResult, ActionState } from "@/shared/action-result";
import { SubmitBankSlipInput, type PaymentStateDto } from "@/shared/schemas/payments";
import { REVIEWS_TAG } from "@/shared/schemas/reviews";

// Account actions (`auth: "customer"`): a customer session is required before any work, and each
// service method checks the actor again and scopes every lookup to that customer.

const PROFILE_PATH = "/account/profile";
const ADDRESSES_PATH = "/account/addresses";
const SECURITY_PATH = "/account/security";
const PRIVACY_PATH = "/account/privacy";

export async function updateNameAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.profile.name", schema: UpdateNameInput, auth: "customer",
    handler: ({ container, rc }, input) => container.customers.account.updateName(rc, input.fullName),
  }, formData);
  if (result.ok) revalidatePath(PROFILE_PATH);
  return result;
}

/** Sends a code to the new address; the form then asks for it. */
export async function requestEmailChangeAction(_prev: ActionState<{ newEmail: string }>, formData: FormData): Promise<ActionState<{ newEmail: string }>> {
  return performCustomerAction({
    name: "customer.email.change_request", edge: "auth", schema: EmailChangeInput, auth: "customer",
    handler: async ({ container, rc }, input) => {
      await container.customers.account.requestEmailChange(rc, input);
      return { newEmail: input.newEmail };
    },
  }, formData);
}

export async function confirmEmailChangeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.email.change_confirm", edge: "auth", notifies: true, schema: ConfirmEmailChangeInput, auth: "customer",
    handler: async ({ container, rc, cookie }, input) => {
      cookie.set((await container.customers.account.confirmEmailChange(rc, input)).sessionToken);
    },
  }, formData);
  if (result.ok) redirect(`${PROFILE_PATH}?email=changed`);
  return result;
}

export async function changePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.password.change", edge: "auth", notifies: true, schema: ChangePasswordInput, auth: "customer",
    handler: async ({ container, rc, cookie }, input) => {
      cookie.set((await container.customers.account.changePassword(rc, input)).sessionToken);
    },
  }, formData);
  if (result.ok) revalidatePath(SECURITY_PATH);
  return result;
}

export async function addAddressAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.address.add", schema: AddressInput, auth: "customer",
    handler: async ({ container, rc }, input) => {
      await container.customers.addresses.addAddress(rc, input);
    },
  }, formData);
  if (result.ok) revalidatePath(ADDRESSES_PATH);
  return result;
}

export async function updateAddressAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.address.update", schema: UpdateAddressInput, auth: "customer",
    handler: ({ container, rc }, input) => container.customers.addresses.updateAddress(rc, input),
  }, formData);
  if (result.ok) revalidatePath(ADDRESSES_PATH);
  return result;
}

export async function removeAddressAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.address.remove", schema: AddressIdInput, auth: "customer",
    handler: ({ container, rc }, input) => container.customers.addresses.removeAddress(rc, input.addressId),
  }, formData);
  if (result.ok) revalidatePath(ADDRESSES_PATH);
  return result;
}

export async function setDefaultAddressAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.address.default", schema: AddressIdInput, auth: "customer",
    handler: ({ container, rc }, input) => container.customers.addresses.setDefaultAddress(rc, input.addressId),
  }, formData);
  if (result.ok) revalidatePath(ADDRESSES_PATH);
  return result;
}

export async function revokeCustomerSessionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.session.revoke", schema: SessionIdInput, auth: "customer",
    handler: ({ container, rc }, input) => container.customers.sessions.revokeSession(rc, input.sessionId),
  }, formData);
  if (result.ok) revalidatePath(SECURITY_PATH);
  return result;
}

export async function customerLogoutAllAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.logout_all", schema: EmptyInput, auth: "customer",
    handler: async ({ container, rc, cookie }) => {
      await container.customers.sessions.logoutAll(rc);
      cookie.clear();
    },
  }, formData);
  if (result.ok) redirect(loginPath("/account"));
  return result;
}

export async function setMarketingConsentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.consent.marketing", schema: MarketingConsentInput, auth: "customer",
    handler: ({ container, rc }, input) => container.customers.privacy.setMarketingConsent(rc, input.consent === "on"),
  }, formData);
  if (result.ok) revalidatePath(PRIVACY_PATH);
  return result;
}

/** Returns the customer's data as pretty-printed JSON; the page offers it as a download. */
export async function exportDataAction(_prev: ActionState<{ json: string }>, formData: FormData): Promise<ActionState<{ json: string }>> {
  return performCustomerAction({
    name: "customer.privacy.export", schema: EmptyInput, auth: "customer",
    handler: async ({ container, rc }) => ({ json: JSON.stringify(await container.customers.privacy.exportData(rc), null, 2) }),
  }, formData);
}

export async function deleteAccountAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await performCustomerAction({
    name: "customer.privacy.delete", schema: DeleteAccountInput, auth: "customer", invalidates: [REVIEWS_TAG],
    handler: async ({ container, rc, cookie }, input) => {
      await container.customers.privacy.deleteAccount(rc, input);
      cookie.clear();
    },
  }, formData);
  if (result.ok) redirect("/?account=deleted");
  return result;
}

/** Sends the verified slip upload for the customer's own bank-transfer order to staff. */
export async function submitBankSlipAction(input: unknown): Promise<ActionResult<PaymentStateDto>> {
  const result = await performCustomerAction({
    name: "payments.submit_slip", edge: "write", invalidates: INVALIDATES_DASHBOARD, notifies: true, schema: SubmitBankSlipInput, auth: "customer",
    handler: ({ container, rc }, data) => container.payments.offline.submitBankSlip(rc, data),
  }, input);
  if (result.ok) revalidatePath(`/account/orders/${result.data.orderNumber}`);
  return result;
}
