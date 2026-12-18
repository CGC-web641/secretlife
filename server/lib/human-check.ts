import "server-only";
import type { HumanVerifier } from "@/server/adapters/human-check/types";
import { HumanCheckFailedError } from "@/server/lib/errors";
import { TURNSTILE_RESPONSE_FIELD } from "@/shared/human-check";

/** The form field the Turnstile widget adds. */
export const TURNSTILE_FIELD = TURNSTILE_RESPONSE_FIELD;

/** Removes the widget's token from the submitted form, so the strict schema never sees it. */
export function takeHumanToken(raw: unknown): { readonly token: string | undefined; readonly rest: unknown } {
  if (raw instanceof FormData) {
    const value = raw.get(TURNSTILE_FIELD);
    raw.delete(TURNSTILE_FIELD);
    return { token: typeof value === "string" ? value : undefined, rest: raw };
  }
  if (typeof raw !== "object" || raw === null || !(TURNSTILE_FIELD in raw)) return { token: undefined, rest: raw };
  const { [TURNSTILE_FIELD]: value, ...rest } = raw as Record<string, unknown>;
  return { token: typeof value === "string" ? value : undefined, rest };
}

/**
 * Verifies the Turnstile token server-side before any database work (guide §10.3). Off when the
 * verifier is disabled (no keys: local development and tests). @throws HumanCheckFailedError
 */
export async function requireHuman(human: HumanVerifier, token: string | undefined, ip: string | undefined): Promise<void> {
  if (!human.enabled) return;
  if (!(await human.verify(token, ip))) throw new HumanCheckFailedError();
}
