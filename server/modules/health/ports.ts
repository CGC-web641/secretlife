import "server-only";

/** Checks that the database answers. Throws if it doesn't. */
export interface DatabaseProbe {
  ping(): Promise<void>;
}

/** Checks that object storage (R2) answers. Throws if it doesn't. */
export interface StorageProbe {
  ping(): Promise<void>;
}
