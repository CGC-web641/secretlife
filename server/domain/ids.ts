import "server-only";
import type { Brand } from "@/server/domain/brand";

// IDs shared across modules. Module-local IDs live in that module's domain folder.
export type OrderId = Brand<string, "OrderId">;
export type AdminUserId = Brand<string, "AdminUserId">;
export type CustomerId = Brand<string, "CustomerId">;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}
