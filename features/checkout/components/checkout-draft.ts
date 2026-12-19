import { CHECKOUT_DRAFT_KEY } from "@/features/cart";
import type { DeliveryForm } from "./checkout-input";
import type { PayMethod } from "./fields";

// What the customer chose and typed at checkout, kept only until the tab closes (session storage),
// because it holds an address and a phone number. The cart itself is saved separately (ADR 0026).

export interface CheckoutDraft {
  readonly step: number;
  readonly form: DeliveryForm;
  readonly extras: string[];
  readonly payment: PayMethod;
  readonly proofVia: "whatsapp" | "email";
}

interface Saved extends CheckoutDraft {
  /** The account's email: another customer signing in on this tab never sees these details. */
  readonly owner: string;
  /** The cart the step was reached with; a changed cart starts at step 1 again. */
  readonly orderKey: string;
}

const isObject = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null;

/** `saved` over `base`, field by field, ignoring anything of another type. */
function mergeForm(base: DeliveryForm, saved: unknown): DeliveryForm {
  if (!isObject(saved)) return base;
  return Object.fromEntries(Object.entries(base).map(([field, value]) => [field, typeof saved[field] === typeof value ? saved[field] : value])) as unknown as DeliveryForm;
}

export function saveDraft(draft: CheckoutDraft, owner: string, orderKey: string): void {
  try {
    sessionStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify({ ...draft, owner, orderKey } satisfies Saved));
  } catch {
    // Storage is blocked or full: the details last as long as the page.
  }
}

/** The details to start from: the saved ones where they are this customer's and still possible, else `initial`. */
export function loadDraft(initial: CheckoutDraft, owner: string, orderKey: string, methods: readonly PayMethod[]): CheckoutDraft {
  let saved: unknown;
  try {
    saved = JSON.parse(sessionStorage.getItem(CHECKOUT_DRAFT_KEY) ?? "null");
  } catch {
    return initial;
  }
  if (!isObject(saved) || saved["owner"] !== owner) return initial;
  const { step, extras, payment, proofVia } = saved;
  return {
    step: saved["orderKey"] === orderKey && (step === 1 || step === 2) ? step : 0,
    form: mergeForm(initial.form, saved["form"]),
    extras: Array.isArray(extras) ? extras.filter((id) => typeof id === "string") : initial.extras,
    payment: methods.find((m) => m === payment) ?? initial.payment,
    proofVia: proofVia === "email" || proofVia === "whatsapp" ? proofVia : initial.proofVia,
  };
}
