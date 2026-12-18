import "server-only";
import { z } from "zod";
import { base64UrlDecode, base64UrlEncode } from "@/server/lib/crypto";
import { ValidationError } from "@/server/lib/errors";

/**
 * Position after the last order of a board page. The board sorts by needed-by date (no date
 * last), then creation time, then id, so the cursor carries all three.
 */
export interface OrderCursor {
  readonly neededBy: string | null;
  readonly createdAt: Date;
  readonly id: string;
}

const CursorSchema = z.strictObject({ n: z.iso.date().nullable(), c: z.iso.datetime(), i: z.uuid() });

export function encodeOrderCursor(cursor: OrderCursor): string {
  const json = JSON.stringify({ n: cursor.neededBy, c: cursor.createdAt.toISOString(), i: cursor.id });
  return base64UrlEncode(new TextEncoder().encode(json));
}

/** @throws ValidationError for anything that isn't a cursor we made. */
export function decodeOrderCursor(raw: string): OrderCursor {
  const invalid = new ValidationError("That page link is no longer valid.");
  const bytes = base64UrlDecode(raw);
  if (!bytes) throw invalid;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw invalid;
  }
  const result = CursorSchema.safeParse(parsed);
  if (!result.success) throw invalid;
  return { neededBy: result.data.n, createdAt: new Date(result.data.c), id: result.data.i };
}
