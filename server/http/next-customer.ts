import "server-only";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { z } from "zod";
import { createRequestContainer, type Container } from "@/server/container";
import type { RequestContext } from "@/server/domain/request-context";
import type { ActionResult } from "@/server/lib/errors";
import { flushOutboxSoon } from "./outbox-flush";
import { runAction, type ActionDefinition, type ActionRuntime, type SessionCookie } from "./action";
import {
  CUSTOMER_COOKIE_CLEAR,
  CUSTOMER_PENDING_COOKIE,
  CUSTOMER_PENDING_COOKIE_OPTIONS,
  CUSTOMER_SESSION_COOKIE,
  CUSTOMER_SESSION_COOKIE_OPTIONS,
  type CustomerCookieAttributes,
} from "./customer-cookie";
import { safeReturnTo } from "@/shared/return-to";
import { CART_COOKIE, CART_COOKIE_OPTIONS } from "./cart-cookie";
import type { CartCookieAccess } from "./checkout-actions";
import { customerGateRedirect } from "./customer-gate";

// Next.js bindings for the storefront account area: server actions, page guards and cookies.
// They read only the customer cookie: the staff cookie is never consulted here.
// Pages redirect for convenience only; every service method authorizes again.

async function cookieHandle(name: string, options: CustomerCookieAttributes): Promise<SessionCookie> {
  const jar = await cookies();
  return {
    get: () => jar.get(name)?.value,
    set: (value) => jar.set(name, value, options),
    clear: () => jar.set(name, "", CUSTOMER_COOKIE_CLEAR),
  };
}

const customerCookie = () => cookieHandle(CUSTOMER_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE_OPTIONS);

/** The encrypted pending-verification ticket (sign-up/forgot → code screen). */
export const pendingCookie = (): Promise<SessionCookie> => cookieHandle(CUSTOMER_PENDING_COOKIE, CUSTOMER_PENDING_COOKIE_OPTIONS);

async function runtime(): Promise<ActionRuntime> {
  return {
    headers: new Headers(await headers()),
    cookie: await customerCookie(),
    createContainer: createRequestContainer,
    flushOutbox: () => flushOutboxSoon(),
    afterResponse: after,
    resolveActor: async (container, raw) => (await container.customers.sessions.resolve(raw)).actor,
  };
}

/** The signed cart cookie (`__Host-sl_cart`) for checkout: read it, and clear it once the order exists. */
export async function cartCookie(): Promise<CartCookieAccess> {
  const jar = await cookies();
  return {
    get: () => jar.get(CART_COOKIE)?.value,
    clear: () => jar.set(CART_COOKIE, "", { ...CART_COOKIE_OPTIONS, maxAge: 0 }),
  };
}

/** Runs a storefront server action through the API contract (`runAction`). */
export async function performCustomerAction<S extends z.ZodType, T>(definition: ActionDefinition<S, T>, raw: unknown): Promise<ActionResult<T>> {
  return runAction(await runtime(), definition, raw);
}

/**
 * Removes the hidden `returnTo` field before the strict schema sees the form, and returns it
 * checked against the allowlist (anything else becomes `/account`).
 */
export function takeReturnTo(formData: FormData): string {
  const value = formData.get("returnTo");
  formData.delete("returnTo");
  return safeReturnTo(typeof value === "string" ? value : undefined);
}

async function withPageContainer<T>(work: (container: Container, rc: RequestContext, raw: string | undefined) => Promise<T>): Promise<T> {
  const container = createRequestContainer({ headers: new Headers(await headers()) });
  try {
    const raw = (await customerCookie()).get();
    const { actor } = await container.customers.sessions.resolve(raw);
    return await work(container, { ...container.rc, actor }, raw);
  } finally {
    await container.dispose();
  }
}

/** The signed-in customer for this render (memoised per request), or null. */
export const currentCustomer = cache(async () => {
  if (!(await customerCookie()).get()) return null; // Signed out: no container, no database.
  return withPageContainer(async (container, _rc, raw) => (await container.customers.sessions.resolve(raw)).identity);
});

/**
 * Guard for account pages: redirects to `/login?returnTo=…` when signed out (and to
 * `/verify-email` when `verified` is required but the email isn't confirmed).
 */
export async function requireCustomerPage(
  returnTo: string,
  options: { readonly verified?: boolean } = {},
): Promise<NonNullable<Awaited<ReturnType<typeof currentCustomer>>>> {
  const identity = await currentCustomer();
  const target = customerGateRedirect(identity, { returnTo, verified: options.verified ?? false });
  if (target !== null || !identity) redirect(target ?? "/login");
  return identity;
}

/** Loads page data as the signed-in customer (services authorize again). */
export async function loadAsCustomer<T>(returnTo: string, load: (container: Container, rc: RequestContext, raw: string | undefined) => Promise<T>): Promise<T> {
  await requireCustomerPage(returnTo);
  return withPageContainer(load);
}

/** Data for the code screens, which have a pending ticket but no session yet. */
export async function loadForPending<T>(load: (container: Container, ticket: string | undefined) => Promise<T>): Promise<T> {
  const ticket = (await pendingCookie()).get();
  const container = createRequestContainer({ headers: new Headers(await headers()) });
  try {
    return await load(container, ticket);
  } finally {
    await container.dispose();
  }
}
