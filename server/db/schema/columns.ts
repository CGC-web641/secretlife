import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

// Shared column builders. Per ADR 0003 there are no database defaults for ids or times:
// services and the seed pass them from the injected Random and Clock.

const buildId = () => uuid("id").primaryKey();
const buildTimestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const buildRequiredTimestamptz = (name: string) => buildTimestamptz(name).notNull();

type IdColumn = ReturnType<typeof buildId>;
type TimestamptzColumn = ReturnType<typeof buildTimestamptz>;
type RequiredTimestamptzColumn = ReturnType<typeof buildRequiredTimestamptz>;

export const id = (): IdColumn => buildId();
export const timestamptz = (name: string): TimestamptzColumn => buildTimestamptz(name);
export const createdAt = (): RequiredTimestamptzColumn => buildRequiredTimestamptz("created_at");
export const updatedAt = (): RequiredTimestamptzColumn => buildRequiredTimestamptz("updated_at");

/** CHECK helper: the text length (in characters) is between min and max inclusive. */
export function lengthBetween(column: AnyPgColumn, min: number, max: number): SQL {
  return sql`char_length(${column}) between ${sql.raw(String(min))} and ${sql.raw(String(max))}`;
}

/** CHECK helper: the value is stored in lower case (emails). */
export function isLowerCase(column: AnyPgColumn): SQL {
  return sql`${column} = lower(${column})`;
}

/** CHECK helper: 64 lowercase hex characters (sha256 / HMAC-SHA256 digests). */
export function isHex64(column: AnyPgColumn): SQL {
  return sql`${column} ~ '^[0-9a-f]{64}$'`;
}

/** CHECK helper: a URL slug such as `classic-photo-frame`. */
export function isSlug(column: AnyPgColumn): SQL {
  return sql`${column} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`;
}
