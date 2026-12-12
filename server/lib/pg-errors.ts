import "server-only";

/** Walks an error and its `cause` chain (the driver and Drizzle wrap Postgres errors). */
function hasPgCode(error: unknown, code: string): boolean {
  for (let current: unknown = error; current instanceof Object; current = (current as { cause?: unknown }).cause) {
    if ((current as { code?: unknown }).code === code) return true;
  }
  return false;
}

/** Postgres unique_violation (23505). */
export function isUniqueViolation(error: unknown): boolean {
  return hasPgCode(error, "23505");
}

/** Postgres foreign_key_violation (23503): a referenced row is missing, or a delete is restricted. */
export function isForeignKeyViolation(error: unknown): boolean {
  return hasPgCode(error, "23503");
}

/** A delete or update refused because other rows still reference the row: `ON DELETE RESTRICT` (23001) or `NO ACTION` (23503). */
export function isReferencedRowViolation(error: unknown): boolean {
  return hasPgCode(error, "23001") || hasPgCode(error, "23503");
}
