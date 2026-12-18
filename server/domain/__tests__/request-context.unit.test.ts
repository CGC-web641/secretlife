import { describe, expect, it } from "vitest";
import type { AdminUserId, CustomerId } from "@/server/domain/ids";
import { isUuid } from "@/server/domain/ids";
import { actorRef, type Actor } from "@/server/domain/request-context";

describe("actorRef", () => {
  it.each<[Actor, { type: string; id: string | null }]>([
    [{ type: "anonymous" }, { type: "anonymous", id: null }],
    [{ type: "payhere" }, { type: "payhere", id: null }],
    [{ type: "customer", id: "c-1" as CustomerId, verified: true }, { type: "customer", id: "c-1" }],
    [{ type: "admin", id: "a-1" as AdminUserId, role: "owner" }, { type: "admin", id: "a-1" }],
    [{ type: "system", job: "order-expiry" }, { type: "system", id: "order-expiry" }],
  ])("describes %j for the audit log", (actor, expected) => {
    expect(actorRef(actor)).toEqual(expected);
  });
});

describe("isUuid", () => {
  it("accepts v4 UUIDs and rejects other strings", () => {
    expect(isUuid("7c9e6679-7425-40de-944b-e07fc1f90ae7")).toBe(true);
    expect(isUuid("SL2052")).toBe(false);
  });
});
