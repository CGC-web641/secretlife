import "server-only";
import { z } from "zod";
import { base64UrlDecode, base64UrlEncode } from "@/server/lib/crypto";
import { ValidationError } from "@/server/lib/errors";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** Query input for cursor-paginated admin lists. */
export const PageParamsSchema = z.strictObject({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});
export type PageParams = z.output<typeof PageParamsSchema>;

/** Position after the last row of a page, ordered by (createdAt desc, id desc). */
export interface Cursor {
  readonly createdAt: Date;
  readonly id: string;
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

const CursorSchema = z.strictObject({ c: z.iso.datetime(), i: z.uuid() });

export function encodeCursor(cursor: Cursor): string {
  const json = JSON.stringify({ c: cursor.createdAt.toISOString(), i: cursor.id });
  return base64UrlEncode(new TextEncoder().encode(json));
}

export function decodeCursor(raw: string): Cursor {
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
  return { createdAt: new Date(result.data.c), id: result.data.i };
}

/**
 * Builds a page from `limit + 1` fetched rows: the extra row only signals that another page
 * exists and is not returned.
 */
export function toPage<T extends { createdAt: Date; id: string }>(rows: readonly T[], limit: number): Page<T> {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const nextCursor = rows.length > limit && last ? encodeCursor(last) : null;
  return { items, nextCursor };
}
