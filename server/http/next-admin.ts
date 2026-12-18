import "server-only";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { z } from "zod";
import { createRequestContainer, type Container } from "@/server/container";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import type { ActionResult } from "@/server/lib/errors";
import { flushOutboxSoon } from "./outbox-flush";
import { runAction, type ActionDefinition, type ActionRuntime, type SessionCookie } from "./action";
import { ADMIN_SESSION_COOKIE, ADMIN_SESSION_COOKIE_CLEAR, ADMIN_SESSION_COOKIE_OPTIONS } from "./admin-cookie";

// Next.js bindings for the admin area: server actions, page guards and the session cookie.
// Pages and layouts redirect for convenience only; every service method authorizes again.

export const ADMIN_LOGIN_PATH = "/admin/login";

async function sessionCookie(): Promise<SessionCookie> {
  const jar = await cookies();
  return {
    get: () => jar.get(ADMIN_SESSION_COOKIE)?.value,
    set: (token) => jar.set(ADMIN_SESSION_COOKIE, token, ADMIN_SESSION_COOKIE_OPTIONS),
    clear: () => jar.set(ADMIN_SESSION_COOKIE, "", ADMIN_SESSION_COOKIE_CLEAR),
  };
}

async function runtime(): Promise<ActionRuntime> {
  return {
    headers: new Headers(await headers()),
    cookie: await sessionCookie(),
    createContainer: createRequestContainer,
    flushOutbox: () => flushOutboxSoon(),
    afterResponse: after,
    resolveActor: async (container, raw) => (await container.auth.sessions.resolve(raw)).actor,
  };
}

/** Runs a server action through the API contract (`runAction`). Call from a `"use server"` file. */
export async function performAction<S extends z.ZodType, T>(definition: ActionDefinition<S, T>, raw: unknown): Promise<ActionResult<T>> {
  return runAction(await runtime(), definition, raw);
}

/** Redirects after a successful action (outside the action's try/catch, as Next requires). */
export function redirectOnSuccess<T>(result: ActionResult<T>, path: string | ((data: T) => string)): ActionResult<T> {
  if (result.ok) redirect(typeof path === "string" ? path : path(result.data));
  return result;
}

/** Builds a container for a page render with the staff actor from the cookie, and disposes it. */
async function withPageContainer<T>(work: (container: Container, rc: RequestContext, raw: string | undefined) => Promise<T>): Promise<T> {
  const container = createRequestContainer({ headers: new Headers(await headers()) });
  try {
    const raw = (await sessionCookie()).get();
    const { actor } = await container.auth.sessions.resolve(raw);
    return await work(container, { ...container.rc, actor }, raw);
  } finally {
    await container.dispose();
  }
}

/** The signed-in staff member for this render (memoised per request), or null. */
export const currentAdmin = cache(async () => {
  if (!(await sessionCookie()).get()) return null; // Signed out: no container, no database.
  return withPageContainer(async (container, _rc, raw) => (await container.auth.sessions.resolve(raw)).identity);
});

/**
 * Guard for every admin page: redirects to the login page without an MFA-verified session, and
 * to the overview when the role isn't allowed. Returns the staff identity.
 */
export async function requireAdminPage(roles?: readonly AdminRole[]): Promise<NonNullable<Awaited<ReturnType<typeof currentAdmin>>>> {
  const identity = await currentAdmin();
  if (!identity) redirect(ADMIN_LOGIN_PATH);
  if (roles && !roles.includes(identity.role)) redirect("/admin");
  return identity;
}

/** Loads page data as the signed-in staff member (services authorize again). */
export async function loadAsAdmin<T>(load: (container: Container, rc: RequestContext, raw: string | undefined) => Promise<T>): Promise<T> {
  await requireAdminPage();
  return withPageContainer(load);
}

/** Loads data for the password-only steps (2FA code, 2FA setup), which have no admin actor yet. */
export async function loadForPendingSession<T>(load: (container: Container, raw: string | undefined) => Promise<T>): Promise<T> {
  return withPageContainer((container, _rc, raw) => load(container, raw));
}
