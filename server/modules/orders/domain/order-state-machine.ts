import "server-only";
import type { Actor } from "@/server/domain/request-context";
import { ConflictError, ForbiddenError } from "@/server/lib/errors";
import type { OrderStage } from "@/shared/schemas/orders";

/** Who moves an order, as the stage table sees it. PayHere and jobs are `system`. */
export type StageActor = "owner" | "designer" | "customer" | "system";

/** Which module performs the transition (the UI never offers `payments` transitions). */
export type TransitionPath = "payments" | "orders" | "proofs";

export interface StageTransition {
  readonly from: OrderStage;
  readonly to: OrderStage;
  readonly actors: readonly StageActor[];
  readonly via: TransitionPath;
  /** Guards the caller enforces with data the table can't see. */
  readonly guard?: "note_required" | "production_complete" | "wall_art_only";
}

const STAFF: readonly StageActor[] = ["designer", "owner"];
const CUSTOMER_OR_STAFF: readonly StageActor[] = ["customer", "designer", "owner"];
const CANCELLABLE: readonly OrderStage[] = ["awaiting_payment", "new", "designing", "proof_sent", "production", "ready_to_ship"];

/**
 * The order stage table (prompt 09; cash on delivery removed, ADR 0015). It is the only place
 * that says which stage changes exist and who may make them. Shipped and cancelled are final.
 */
export const STAGE_TRANSITIONS: readonly StageTransition[] = [
  // Payment confirmed (card notify or bank verification): the payments module makes this change.
  { from: "awaiting_payment", to: "new", actors: ["system"], via: "payments" },
  { from: "new", to: "designing", actors: STAFF, via: "orders" },
  // Only through proofs.send (prompt 10), which uploads and records the proof.
  { from: "designing", to: "proof_sent", actors: STAFF, via: "proofs" },
  // The customer asks for changes, or staff record changes the customer sent on WhatsApp.
  { from: "proof_sent", to: "designing", actors: CUSTOMER_OR_STAFF, via: "proofs", guard: "note_required" },
  // The customer approves, or staff record an approval received on WhatsApp.
  { from: "proof_sent", to: "production", actors: CUSTOMER_OR_STAFF, via: "proofs" },
  // The "Ready to ship" button: the customer hears that the order is done (ADR 0033).
  { from: "production", to: "ready_to_ship", actors: STAFF, via: "orders", guard: "production_complete" },
  // Ready-made wall art has no design, proof or production to wait for.
  { from: "new", to: "ready_to_ship", actors: STAFF, via: "orders", guard: "wall_art_only" },
  { from: "designing", to: "ready_to_ship", actors: STAFF, via: "orders", guard: "wall_art_only" },
  { from: "ready_to_ship", to: "shipped", actors: STAFF, via: "orders" },
  { from: "production", to: "shipped", actors: STAFF, via: "orders", guard: "production_complete" },
  ...CANCELLABLE.map((from): StageTransition => ({ from, to: "cancelled", actors: ["owner"], via: "orders" })),
];

/** Maps a request's actor to a stage actor; anonymous visitors are no one. */
export function stageActorOf(actor: Actor): StageActor | null {
  switch (actor.type) {
    case "admin":
      return actor.role;
    case "customer":
      return "customer";
    case "system":
    case "payhere":
      return "system";
    case "anonymous":
      return null;
  }
}

function findTransition(from: OrderStage, to: OrderStage): StageTransition | undefined {
  return STAGE_TRANSITIONS.find((t) => t.from === from && t.to === to);
}

/** Whether `actor` may move an order from `from` to `to` (role check only; guards are separate). */
export function canTransition(from: OrderStage, to: OrderStage, actor: StageActor | null): boolean {
  if (actor === null) return false;
  return findTransition(from, to)?.actors.includes(actor) ?? false;
}

/**
 * The stages the UI may offer this actor for an order: every allowed transition except the ones
 * the payments module makes on its own, and wall-art-only ones for an order with a personalised frame.
 */
export function allowedNextStages(order: { readonly stage: OrderStage; readonly wallArtOnly?: boolean }, actor: StageActor | null): OrderStage[] {
  return STAGE_TRANSITIONS
    .filter((t) => t.from === order.stage && t.via !== "payments" && (t.guard !== "wall_art_only" || order.wallArtOnly === true) && canTransition(t.from, t.to, actor))
    .map((t) => t.to);
}

/**
 * Throws unless the transition exists and the actor may make it.
 * @throws ConflictError when there is no such transition (the order is in another stage now),
 *   ForbiddenError when the actor's role may not make it.
 */
export function assertTransition(from: OrderStage, to: OrderStage, actor: StageActor | null): StageTransition {
  const transition = findTransition(from, to);
  if (!transition) throw new ConflictError("Order was updated by someone else, refresh");
  if (actor === null || !transition.actors.includes(actor)) throw new ForbiddenError();
  return transition;
}
