import "server-only";
import { argon2id, argon2Verify } from "hash-wasm";
import type { Random } from "@/server/adapters/random";
import type { PasswordHasher } from "../ports";

/** OWASP minimum for argon2id: m = 19 MiB, t = 2, p = 1 (prompt 03). */
export const ARGON2_PARAMS = { memorySize: 19_456, iterations: 2, parallelism: 1, hashLength: 32 } as const;
const SALT_BYTES = 16;

// A real argon2id hash (same parameters) of a random value nobody knows. Verifying against it
// costs the same as a real check, which hides whether an account exists.
const DUMMY_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$WWhiUYxheT862AHE4EFpVQ$zL3F04vF/J/q4HZpX9vOHW9aLfOibHXD8WdoLJFftmY";

export class Argon2idPasswordHasher implements PasswordHasher {
  constructor(private readonly random: Random) {}

  hash(password: string): Promise<string> {
    return argon2id({ password, salt: this.random.bytes(SALT_BYTES), ...ARGON2_PARAMS, outputType: "encoded" });
  }

  async verify(encodedHash: string, password: string): Promise<boolean> {
    try {
      return await argon2Verify({ password, hash: encodedHash });
    } catch {
      return false;
    }
  }

  async verifyDummy(password: string): Promise<void> {
    await this.verify(DUMMY_HASH, password);
  }
}
