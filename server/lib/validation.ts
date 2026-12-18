import "server-only";
import { z } from "zod";
import { ValidationError, type FieldErrors } from "@/server/lib/errors";

/** Converts a Zod error into a ValidationError with per-field messages for forms. */
export function toValidationError(error: z.ZodError): ValidationError {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return new ValidationError(undefined, fieldErrors as FieldErrors);
}

/** Parses untrusted input with a (strict) schema, throwing ValidationError on failure. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw toValidationError(result.error);
  return result.data;
}
