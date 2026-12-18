import { describe, expect, it } from "vitest";
import { ValidationError } from "@/server/lib/errors";
import { PageParamsSchema, decodeCursor, encodeCursor, toPage } from "@/server/lib/pagination";

const row = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  createdAt: new Date(Date.UTC(2026, 0, 10 - n)),
});

describe("cursor encoding", () => {
  it("round-trips createdAt and id", () => {
    const cursor = { createdAt: new Date("2026-03-01T10:00:00.000Z"), id: "7c9e6679-7425-40de-944b-e07fc1f90ae7" };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each(["not base64!", "e30", encodeCursorLike({ c: "yesterday", i: "x" })])("rejects a tampered cursor (%s)", (raw) => {
    expect(() => decodeCursor(raw)).toThrow(ValidationError);
  });

  it("rejects a cursor that isn't JSON", () => {
    expect(() => decodeCursor("bm90IGpzb24")).toThrow(ValidationError);
  });
});

function encodeCursorLike(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

describe("toPage", () => {
  it("returns a next cursor when there are more rows than the limit", () => {
    const page = toPage([row(1), row(2), row(3)], 2);
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).not.toBeNull();
    expect(decodeCursor(page.nextCursor ?? "").id).toBe(row(2).id);
  });

  it("returns no cursor on the last page", () => {
    expect(toPage([row(1)], 2).nextCursor).toBeNull();
  });
});

describe("PageParamsSchema", () => {
  it("defaults to 20 and caps at 100", () => {
    expect(PageParamsSchema.parse({}).limit).toBe(20);
    expect(PageParamsSchema.safeParse({ limit: 101 }).success).toBe(false);
  });

  it("rejects unknown keys", () => {
    expect(PageParamsSchema.safeParse({ limit: 5, sort: "x" }).success).toBe(false);
  });
});
