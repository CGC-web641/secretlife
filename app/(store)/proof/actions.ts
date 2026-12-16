"use server";
import { INVALIDATES_DASHBOARD } from "@/shared/schemas/dashboard";
import { revalidatePath } from "next/cache";
import { performCustomerAction } from "@/server/http/next-customer";
import type { ActionResult } from "@/shared/action-result";
import { ProofOrderDecisionInput, ProofTokenDecisionInput, type ProofDecisionResultDto } from "@/shared/schemas/proofs";

// Proof decisions (prompt 10, `auth: "customer"`): only the order's owner may answer, the service
// checks ownership, the stage and the version again, and rate-limits by IP.

type DecisionFields = { readonly decision?: unknown; readonly note?: unknown };

function fieldsOf(input: unknown): DecisionFields {
  return typeof input === "object" && input !== null ? (input as DecisionFields) : {};
}

function refresh(result: ActionResult<ProofDecisionResultDto>): ActionResult<ProofDecisionResultDto> {
  if (result.ok) revalidatePath(`/account/orders/${result.data.orderNumber}`);
  return result;
}

/** Approve or ask for changes on the proof a `/proof/[token]` link points to (bound to the token). */
export async function decideProofAction(token: string, input: unknown): Promise<ActionResult<ProofDecisionResultDto>> {
  return refresh(await performCustomerAction({
    name: "proofs.decide", invalidates: INVALIDATES_DASHBOARD, notifies: true, schema: ProofTokenDecisionInput, auth: "customer",
    handler: ({ container, rc }, data) => container.proofs.decisions.decideByToken(rc, data),
  }, { ...fieldsOf(input), token }));
}

/** The same decision on the order's latest proof, from `/account/orders/[number]/proof`. */
export async function decideOrderProofAction(number: string, input: unknown): Promise<ActionResult<ProofDecisionResultDto>> {
  return refresh(await performCustomerAction({
    name: "proofs.decide_for_order", invalidates: INVALIDATES_DASHBOARD, notifies: true, schema: ProofOrderDecisionInput, auth: "customer",
    handler: ({ container, rc }, data) => container.proofs.decisions.decideForOrder(rc, data),
  }, { ...fieldsOf(input), number }));
}
