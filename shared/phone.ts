// Sri Lankan mobile numbers. Client-safe: the checkout form and the server use the same rules.

/** E.164 form of a Sri Lankan mobile: +947XXXXXXXX. */
export const LK_MOBILE_E164 = /^\+947\d{8}$/;

/**
 * Normalises a Sri Lankan mobile number to E.164 (`0771234567` → `+94771234567`). Spaces, dashes
 * and brackets are ignored; `0`, `94`, `+94` and `0094` prefixes are accepted. Returns null for
 * anything else, including landlines (`011…`).
 */
export function normaliseLkMobile(raw: string): string | null {
  const digits = raw.replace(/[\s\-()]/g, "");
  const match = /^(?:\+94|0094|94|0)(7\d{8})$/.exec(digits);
  return match ? `+94${match[1]}` : null;
}
