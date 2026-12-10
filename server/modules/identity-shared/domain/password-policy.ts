import "server-only";
import { ValidationError } from "@/server/lib/errors";
import { COMMON_PASSWORDS_TEXT } from "../data/common-passwords";

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

let common: ReadonlySet<string> | undefined;

/** True when the password (case-insensitive) is one of the 10,000 most common passwords. */
export function isBreached(password: string): boolean {
  common ??= new Set(COMMON_PASSWORDS_TEXT.split("\n"));
  return common.has(password.toLowerCase());
}

/** Problems with a candidate password, empty when it is acceptable. Length counts code points. */
export function passwordPolicyProblems(password: string, email: string): string[] {
  const length = [...password].length;
  const problems: string[] = [];
  if (length < PASSWORD_MIN_LENGTH) problems.push(`Use at least ${PASSWORD_MIN_LENGTH} characters.`);
  if (length > PASSWORD_MAX_LENGTH) problems.push(`Use at most ${PASSWORD_MAX_LENGTH} characters.`);
  if (isBreached(password)) problems.push("This password is too common. Choose another.");
  if (password.trim().toLowerCase() === email.trim().toLowerCase()) problems.push("Don't use your email as your password.");
  return problems;
}

/** Throws a ValidationError on the `password` field when the policy isn't met. */
export function validatePasswordPolicy(password: string, email: string): void {
  const problems = passwordPolicyProblems(password, email);
  if (problems.length > 0) throw new ValidationError("Choose a stronger password.", { password: problems });
}
