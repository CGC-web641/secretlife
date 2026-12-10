import "server-only";

/** Hashes and checks passwords. Implementations must be slow and salted (argon2id). */
export interface PasswordHasher {
  /** Encoded hash including the algorithm, parameters and salt. */
  hash(password: string): Promise<string>;
  /** Constant-time check. Returns false (never throws) for a malformed stored hash. */
  verify(encodedHash: string, password: string): Promise<boolean>;
  /**
   * Spends the same time as `verify` without a real hash, so "unknown email" and
   * "wrong password" take similar time.
   */
  verifyDummy(password: string): Promise<void>;
}
