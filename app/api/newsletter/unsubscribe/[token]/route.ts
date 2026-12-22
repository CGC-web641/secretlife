import { handleRoute } from "@/server/http/handle-route";
import { jsonResponse } from "@/server/lib/http";
import { NotFoundError } from "@/server/lib/errors";

// @guard: the signed token in the path (HMAC); NewsletterService only stops that recipient's emails
// @schema: none (the body is never read; the token is checked against its signature)

type Context = { readonly params: Promise<{ readonly token: string }> };

/** One-click unsubscribe (RFC 8058): mail apps post here from their own servers, so there is no Origin to check. */
export const POST = handleRoute<Context>({ name: "newsletter.unsubscribe", edge: "api" }, async (_request, container, { params }) => {
  if (!(await container.marketing.newsletter.unsubscribe(container.rc, (await params).token))) throw new NotFoundError();
  return jsonResponse({ ok: true });
});

/** A person who opens the same address gets the page with the button. */
export const GET = handleRoute<Context>({ name: "newsletter.unsubscribe_page", edge: "api" }, async (_request, container, { params }) =>
  new Response(null, { status: 303, headers: { Location: `${container.ports.appUrl}/newsletter/unsubscribe/${encodeURIComponent((await params).token)}`, "Cache-Control": "private, no-store" } }));
