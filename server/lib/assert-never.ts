import "server-only";

/** Ends an exhaustive `switch` on a union. Reaching it is a programming error. */
export function assertNever(value: never): never {
  throw new Error(`Unhandled variant: ${JSON.stringify(value)}`);
}
