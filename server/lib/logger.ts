import "server-only";

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Readonly<Record<string, unknown>>;

/** Structured logger port. `event` is a stable dotted name, e.g. `order.stage_changed`. */
export interface Logger {
  debug(event: string, fields?: LogFields): void;
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
  child(bindings: LogFields): Logger;
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const REDACTED = "[redacted]";
const MAX_DEPTH = 5;

/**
 * Key fragments that mark a field as secret or personal data (security rules: never log
 * bodies, cookies, Authorization, tokens, signatures, email, phone, address or signed URLs).
 * Matched case-insensitively against the key with `_`/`-` removed.
 */
const DENY_KEY_FRAGMENTS = [
  "password", "passcode", "secret", "token", "authorization", "cookie", "signature", "md5sig",
  "otp", "recovery", "apikey", "privatekey", "email", "phone", "mobile", "address", "card", "cvv",
  "expiry", "firstname", "lastname", "fullname", "customername", "body", "signedurl", "nic",
] as const;

const EMAIL_PATTERN = /[^\s@"'<>]+@[^\s@"'<>]+\.[A-Za-z]{2,}/g;
const SIGNED_QUERY_PATTERN = /([?&](?:X-Amz-[A-Za-z-]+|signature|sig|token|hash)=)[^&\s"']+/gi;

function isDeniedKey(key: string): boolean {
  const normalised = key.toLowerCase().replace(/[_-]/g, "");
  return DENY_KEY_FRAGMENTS.some((fragment) => normalised.includes(fragment));
}

function redactString(value: string): string {
  return value.replace(EMAIL_PATTERN, "[redacted-email]").replace(SIGNED_QUERY_PATTERN, `$1${REDACTED}`);
}

function serialiseError(error: Error, depth: number): Record<string, unknown> {
  const out: Record<string, unknown> = { name: error.name, message: redactString(error.message) };
  if (error.stack) out.stack = redactString(error.stack.split("\n").slice(0, 6).join("\n"));
  if (error.cause !== undefined) out.cause = redactValue(error.cause, depth + 1);
  return out;
}

function redactObject(value: object, depth: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    out[key] = isDeniedKey(key) ? REDACTED : redactValue(inner, depth + 1);
  }
  return out;
}

/** Returns a copy of `value` with denied keys and personal-looking strings redacted. */
export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return "[truncated]";
  if (typeof value === "string") return redactString(value);
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Error) return serialiseError(value, depth);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));
  return redactObject(value, depth);
}

export type LogSink = (line: string) => void;

/** Writes one redacted JSON line per entry. Workers Logs and `next dev` both read stdout. */
export class JsonLogger implements Logger {
  constructor(
    private readonly options: {
      readonly level: LogLevel;
      readonly now: () => Date;
      readonly sink?: LogSink;
      readonly bindings?: LogFields;
    },
  ) {}

  debug(event: string, fields?: LogFields): void {
    this.write("debug", event, fields);
  }

  info(event: string, fields?: LogFields): void {
    this.write("info", event, fields);
  }

  warn(event: string, fields?: LogFields): void {
    this.write("warn", event, fields);
  }

  error(event: string, fields?: LogFields): void {
    this.write("error", event, fields);
  }

  child(bindings: LogFields): Logger {
    return new JsonLogger({ ...this.options, bindings: { ...this.options.bindings, ...bindings } });
  }

  private write(level: LogLevel, event: string, fields?: LogFields): void {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[this.options.level]) return;
    const entry = redactValue({ ...this.options.bindings, ...fields });
    const line = JSON.stringify({ level, event, time: this.options.now().toISOString(), ...(entry as object) });
    (this.options.sink ?? console.log)(line);
  }
}

/** Captures entries in memory so tests can assert on them. Applies the same redaction. */
export class MemoryLogger implements Logger {
  readonly entries: { level: LogLevel; event: string; fields: Record<string, unknown> }[];

  constructor(
    private readonly bindings: LogFields = {},
    entries?: { level: LogLevel; event: string; fields: Record<string, unknown> }[],
  ) {
    this.entries = entries ?? [];
  }

  debug(event: string, fields?: LogFields): void {
    this.push("debug", event, fields);
  }

  info(event: string, fields?: LogFields): void {
    this.push("info", event, fields);
  }

  warn(event: string, fields?: LogFields): void {
    this.push("warn", event, fields);
  }

  error(event: string, fields?: LogFields): void {
    this.push("error", event, fields);
  }

  child(bindings: LogFields): Logger {
    return new MemoryLogger({ ...this.bindings, ...bindings }, this.entries);
  }

  private push(level: LogLevel, event: string, fields?: LogFields): void {
    const redacted = redactValue({ ...this.bindings, ...fields }) as Record<string, unknown>;
    this.entries.push({ level, event, fields: redacted });
  }
}
