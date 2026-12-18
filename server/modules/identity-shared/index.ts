import "server-only";
import type { Random } from "@/server/adapters/random";
import { Argon2idPasswordHasher } from "./infra/argon2id-password-hasher";
import type { PasswordHasher } from "./ports";

// Building blocks shared by staff auth (prompt 03) and customer accounts (prompt 03B).
// Identities stay separate: this module has no tables, sessions or cookies of its own.
export type { PasswordHasher } from "./ports";
export { ARGON2_PARAMS } from "./infra/argon2id-password-hasher";
export {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  isBreached,
  passwordPolicyProblems,
  validatePasswordPolicy,
} from "./domain/password-policy";

/** Wiring for the composition root (and the seed scripts). */
export function createPasswordHasher(random: Random): PasswordHasher {
  return new Argon2idPasswordHasher(random);
}
