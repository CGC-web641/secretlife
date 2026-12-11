import "server-only";
import type { Container } from "@/server/container";

export type AccountSummaryDto = { readonly signedIn: false } | { readonly signedIn: true; readonly firstName: string };

/** The header's view of the customer session: a first name at most, never the email. */
export async function accountSummary(container: Pick<Container, "customers">, raw: string | undefined): Promise<AccountSummaryDto> {
  if (!raw) return { signedIn: false };
  const { identity } = await container.customers.sessions.resolve(raw);
  if (!identity) return { signedIn: false };
  return { signedIn: true, firstName: identity.fullName.split(/\s+/)[0] ?? identity.fullName };
}

/** One cookie's value from a `Cookie` header, or undefined. */
export function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim() || undefined;
  }
  return undefined;
}
