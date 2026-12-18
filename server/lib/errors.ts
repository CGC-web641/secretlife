import "server-only";

import type { ActionResult, ErrorCode, FieldErrors } from "@/shared/action-result";

export type { ActionResult, ErrorCode, FieldErrors } from "@/shared/action-result";

/**
 * Base class for expected failures. `message` is shown to the client, so write it for the
 * customer or staff member and never put internals, ids or personal data in it.
 */
export abstract class AppError extends Error {
  abstract readonly code: ErrorCode;
  abstract readonly status: number;

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  readonly code = "VALIDATION";
  readonly status = 400;
  constructor(
    message = "Some details are missing or invalid.",
    readonly fieldErrors?: FieldErrors,
  ) {
    super(message);
  }
}

export class UnauthorizedError extends AppError {
  readonly code = "UNAUTHORIZED";
  readonly status = 401;
  constructor(message = "Please sign in to continue.") {
    super(message);
  }
}

export class ForbiddenError extends AppError {
  readonly code = "FORBIDDEN";
  readonly status = 403;
  constructor(message = "You don't have permission to do that.") {
    super(message);
  }
}

export class NotFoundError extends AppError {
  readonly code = "NOT_FOUND";
  readonly status = 404;
  constructor(message = "We couldn't find that.") {
    super(message);
  }
}

export class ConflictError extends AppError {
  readonly code = "CONFLICT";
  readonly status = 409;
  constructor(message = "This was changed by someone else. Refresh and try again.") {
    super(message);
  }
}

export class GoneError extends AppError {
  readonly code = "GONE";
  readonly status = 410;
  constructor(message = "This link has expired.") {
    super(message);
  }
}

export class RateLimitedError extends AppError {
  readonly code = "RATE_LIMITED";
  readonly status = 429;
  constructor(
    readonly retryAfterSeconds: number,
    message = "Too many attempts. Please wait a moment and try again.",
  ) {
    super(message);
  }
}

/** The Turnstile check failed or was missing (bot protection, guide §10.3). */
export class HumanCheckFailedError extends AppError {
  readonly code = "HUMAN_CHECK_FAILED";
  readonly status = 400;
  constructor(message = "We couldn't confirm you're not a robot. Please try again.") {
    super(message);
  }
}

export class PaymentError extends AppError {
  readonly code = "PAYMENT";
  readonly status = 402;
  constructor(message = "The payment couldn't be completed.") {
    super(message);
  }
}

/** Unexpected failure. The message given here is for logs only; clients see a generic one. */
export class InternalError extends AppError {
  readonly code = "INTERNAL";
  readonly status = 500;
  constructor(message = "Internal error", options?: { cause?: unknown }) {
    super(message, options);
  }
}

const GENERIC_INTERNAL_MESSAGE = "Something went wrong on our side. Please try again.";

interface PublicError {
  readonly code: ErrorCode;
  readonly status: number;
  readonly message: string;
  readonly fieldErrors?: FieldErrors;
}

/** What a client may see about an error: AppError details, or a generic 500 for anything else. */
export function toPublicError(e: unknown): PublicError {
  if (!(e instanceof AppError) || e instanceof InternalError) {
    return { code: "INTERNAL", status: 500, message: GENERIC_INTERNAL_MESSAGE };
  }
  if (e instanceof ValidationError && e.fieldErrors) {
    return { code: e.code, status: e.status, message: e.message, fieldErrors: e.fieldErrors };
  }
  return { code: e.code, status: e.status, message: e.message };
}

/** Maps an error to the JSON error response `{ error: { code, message, requestId } }`. */
export function toHttp(e: unknown, requestId: string): Response {
  const pub = toPublicError(e);
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  if (e instanceof RateLimitedError) headers.set("Retry-After", String(e.retryAfterSeconds));
  return Response.json(
    { error: { code: pub.code, message: pub.message, requestId } },
    { status: pub.status, headers },
  );
}

/** Server actions never throw to the client: they return this shape instead. */
export function toActionResult(e: unknown): ActionResult<never> {
  const { status: _status, ...error } = toPublicError(e);
  return { ok: false, error };
}

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}
