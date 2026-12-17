import "server-only";
import type { Container } from "@/server/container";
import { timingSafeEqual } from "@/server/lib/crypto";
import { UnauthorizedError } from "@/server/lib/errors";

/**
 * `Authorization: Bearer <CRON_SECRET>`, compared in constant time, for server-to-server callers
 * (the cron fallback, the deep health check). No secret configured: nobody passes.
 * @throws UnauthorizedError
 */
export function requireCronSecret(request: Request, c: Container): void {
  const header = request.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  const secret = c.env.CRON_SECRET;
  const ok = timingSafeEqual(provided, secret ?? "");
  if (!ok || secret === undefined || provided === "") throw new UnauthorizedError("Not allowed.");
}
