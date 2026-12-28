"use server";
import { revalidatePath } from "next/cache";
import { performAction } from "@/server/http/next-admin";
import type { ActionResult } from "@/shared/action-result";
import { REVIEWS_TAG } from "@/shared/schemas/reviews";
import {
  AdminCustomerIdInput, AdminDeleteCustomerInput, SetCustomerDisabledInput, type AdminCustomerRowDto,
} from "@/shared/schemas/admin-customers";

// Admin → Customers (prompt 13). Staff session required; each service method allows the owner only
// and audits the change or export.

const pathOf = (customerId: string) => `/admin/customers/${customerId}`;

/** Bans an account with a reason (signed out everywhere, reviews hidden) or lifts the ban. */
export async function setCustomerDisabledAction(input: unknown): Promise<ActionResult<AdminCustomerRowDto>> {
  const result = await performAction({
    name: "customers.set_disabled", schema: SetCustomerDisabledInput, auth: "staff", invalidates: [REVIEWS_TAG],
    handler: ({ container, rc }, data) => container.customers.admin.setDisabled(rc, data),
  }, input);
  if (result.ok) revalidatePath(pathOf(result.data.id));
  return result;
}

/** The customer's data as JSON, for a verified PDPA access request. */
export async function exportCustomerDataAction(input: unknown): Promise<ActionResult<Record<string, unknown>>> {
  return performAction({
    name: "customers.export_data", schema: AdminCustomerIdInput, auth: "staff",
    handler: ({ container, rc }, data) => container.customers.admin.exportData(rc, data),
  }, input);
}

/** Erases the account on the customer's verified request (typed DELETE confirmation). */
export async function deleteCustomerAction(input: unknown): Promise<ActionResult<null>> {
  const result = await performAction({
    name: "customers.delete", notifies: true, schema: AdminDeleteCustomerInput, auth: "staff", invalidates: [REVIEWS_TAG],
    handler: async ({ container, rc }, data) => {
      await container.customers.admin.deleteAccount(rc, data);
      return null;
    },
  }, input);
  if (result.ok) revalidatePath("/admin/customers");
  return result;
}
