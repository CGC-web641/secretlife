import { describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError } from "@/server/lib/errors";
import { ORDER_STAGES, type OrderStage } from "@/shared/schemas/orders";
import {
  allowedNextStages,
  assertTransition,
  canTransition,
  STAGE_TRANSITIONS,
  stageActorOf,
  type StageActor,
} from "../domain/order-state-machine";

// The prompt 09 table, written out independently of the implementation (cash on delivery
// removed: ADR 0015). Every other (from, to, actor) combination must be refused.
const SPEC: readonly (readonly [OrderStage, OrderStage, readonly StageActor[]])[] = [
  ["awaiting_payment", "new", ["system"]],
  ["new", "designing", ["designer", "owner"]],
  ["designing", "proof_sent", ["designer", "owner"]],
  ["proof_sent", "designing", ["customer", "designer", "owner"]],
  ["proof_sent", "production", ["customer", "designer", "owner"]],
  // "Ready to ship" (ADR 0033); from new and designing for orders with only wall art.
  ["production", "ready_to_ship", ["designer", "owner"]],
  ["new", "ready_to_ship", ["designer", "owner"]],
  ["designing", "ready_to_ship", ["designer", "owner"]],
  ["ready_to_ship", "shipped", ["designer", "owner"]],
  ["production", "shipped", ["designer", "owner"]],
  ["awaiting_payment", "cancelled", ["owner"]],
  ["new", "cancelled", ["owner"]],
  ["designing", "cancelled", ["owner"]],
  ["proof_sent", "cancelled", ["owner"]],
  ["production", "cancelled", ["owner"]],
  ["ready_to_ship", "cancelled", ["owner"]],
];
const ACTORS: readonly (StageActor | null)[] = ["owner", "designer", "customer", "system", null];

const expected = (from: OrderStage, to: OrderStage, actor: StageActor | null): boolean =>
  actor !== null && SPEC.some(([f, t, who]) => f === from && t === to && who.includes(actor));

const matrix = ORDER_STAGES.flatMap((from) => ORDER_STAGES.flatMap((to) => ACTORS.map((actor) => [from, to, actor, expected(from, to, actor)] as const)));

describe("order state machine", () => {
  it.each(matrix)("%s → %s by %s: allowed = %s", (from, to, actor, allowed) => {
    expect(canTransition(from, to, actor)).toBe(allowed);
  });

  it("has exactly the transitions in the table", () => {
    expect(STAGE_TRANSITIONS.map((t) => [t.from, t.to, [...t.actors].sort()])).toEqual(
      expect.arrayContaining(SPEC.map(([f, t, who]) => [f, t, [...who].sort()])),
    );
    expect(STAGE_TRANSITIONS).toHaveLength(SPEC.length);
  });

  it("treats shipped and cancelled as final for everyone", () => {
    for (const stage of ["shipped", "cancelled"] as const) {
      for (const actor of ACTORS) expect(allowedNextStages({ stage }, actor)).toEqual([]);
    }
  });

  it.each([
    ["owner", "awaiting_payment", ["cancelled"]],
    ["designer", "awaiting_payment", []],
    ["owner", "new", ["designing", "cancelled"]],
    ["designer", "new", ["designing"]],
    ["designer", "designing", ["proof_sent"]],
    ["owner", "proof_sent", ["designing", "production", "cancelled"]],
    ["designer", "proof_sent", ["designing", "production"]],
    ["customer", "proof_sent", ["designing", "production"]],
    ["owner", "production", ["ready_to_ship", "shipped", "cancelled"]],
    ["designer", "production", ["ready_to_ship", "shipped"]],
    ["owner", "ready_to_ship", ["shipped", "cancelled"]],
    ["system", "awaiting_payment", []],
    [null, "new", []],
  ] as const)("offers %s on a %s order: %j", (actor, stage, next) => {
    expect(allowedNextStages({ stage }, actor)).toEqual(next);
  });

  it("offers Ready to ship before production only when everything is wall art", () => {
    expect(allowedNextStages({ stage: "new", wallArtOnly: true }, "designer")).toEqual(["designing", "ready_to_ship"]);
    expect(allowedNextStages({ stage: "new", wallArtOnly: false }, "designer")).toEqual(["designing"]);
  });

  it("never offers the payment confirmation in the UI (the payments module makes it)", () => {
    expect(canTransition("awaiting_payment", "new", "system")).toBe(true);
    expect(allowedNextStages({ stage: "awaiting_payment" }, "system")).toEqual([]);
  });

  it("maps request actors to stage actors", () => {
    expect(stageActorOf({ type: "admin", id: "a" as never, role: "designer" })).toBe("designer");
    expect(stageActorOf({ type: "admin", id: "a" as never, role: "owner" })).toBe("owner");
    expect(stageActorOf({ type: "customer", id: "c" as never, verified: true })).toBe("customer");
    expect(stageActorOf({ type: "system", job: "expiry" })).toBe("system");
    expect(stageActorOf({ type: "payhere" })).toBe("system");
    expect(stageActorOf({ type: "anonymous" })).toBeNull();
  });

  it("asserts a transition: conflict when it doesn't exist, forbidden for the wrong role", () => {
    expect(assertTransition("new", "designing", "designer")).toMatchObject({ via: "orders" });
    expect(assertTransition("production", "shipped", "owner")).toMatchObject({ guard: "production_complete" });
    expect(() => assertTransition("designing", "designing", "owner")).toThrow(ConflictError);
    expect(() => assertTransition("shipped", "cancelled", "owner")).toThrow(ConflictError);
    expect(() => assertTransition("new", "cancelled", "designer")).toThrow(ForbiddenError);
    expect(() => assertTransition("new", "designing", null)).toThrow(ForbiddenError);
  });
});
