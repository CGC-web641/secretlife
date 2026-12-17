// Result shape of every server action. Client-safe: forms import it to read errors.

export type ErrorCode =
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "GONE"
  | "RATE_LIMITED"
  | "HUMAN_CHECK_FAILED"
  | "PAYMENT"
  | "INTERNAL";

export type FieldErrors = Readonly<Record<string, readonly string[]>>;

export type ActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false;
      readonly error: { readonly code: ErrorCode; readonly message: string; readonly fieldErrors?: FieldErrors };
    };

/** `useActionState` state: null before the first submit. */
export type ActionState<T = unknown> = ActionResult<T> | null;
