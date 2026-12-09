import "server-only";

/** Checks that the database answers. Throws if it doesn't. */
export interface DatabaseProbe {
  ping(): Promise<void>;
}
