import "server-only";
import type { AdminUserId, CustomerId } from "@/server/domain/ids";

export type AdminRole = "owner" | "designer";

/** Who is making the request. Services authorize against this, never against UI state. */
export type Actor =
  | { readonly type: "anonymous" }
  /** A signed-in customer (prompt 03B). `verified`: the email has been confirmed with an OTP. */
  | { readonly type: "customer"; readonly id: CustomerId; readonly verified: boolean }
  | { readonly type: "admin"; readonly id: AdminUserId; readonly role: AdminRole }
  | { readonly type: "system"; readonly job: string }
  | { readonly type: "payhere" };

export type ActorType = Actor["type"];

/** Per-request data passed to service methods (replaces the architecture doc's `Ctx`; see ADR 0002). */
export interface RequestContext {
  readonly actor: Actor;
  readonly requestId: string;
  readonly ip?: string | undefined;
  /** For the audit log only; capped in length by the composition root. */
  readonly userAgent?: string | undefined;
}

export const ANONYMOUS: Actor = { type: "anonymous" };

/** Stable (type, id) pair for audit rows. */
export function actorRef(actor: Actor): { readonly type: ActorType; readonly id: string | null } {
  switch (actor.type) {
    case "customer":
    case "admin":
      return { type: actor.type, id: actor.id };
    case "system":
      return { type: actor.type, id: actor.job };
    case "anonymous":
    case "payhere":
      return { type: actor.type, id: null };
  }
}
