import "server-only";
import type { EmailAdapter, EmailMessage } from "@/server/adapters/email/types";
import { InternalError } from "@/server/lib/errors";

type AppEnv = "development" | "test" | "staging" | "production";

/** Shows only the first character and the domain: `j***@example.com`. */
export function maskEmail(address: string): string {
  const at = address.lastIndexOf("@");
  if (at < 1) return "***";
  return `${address[0]}***${address.slice(at)}`;
}

/**
 * Local development only: prints each email's subject and plain text (which holds the sign-in
 * code) to the server console, then hands it to the wrapped adapter. It can't be created for
 * any other APP_ENV, so codes are never printed in tests, staging or production.
 */
export class DevConsoleEmailAdapter implements EmailAdapter {
  private constructor(
    private readonly inner: EmailAdapter,
    private readonly print: (line: string) => void,
  ) {}

  /** @throws InternalError unless `appEnv` is `development`. */
  static create(appEnv: AppEnv, inner: EmailAdapter, print: (line: string) => void): DevConsoleEmailAdapter {
    if (appEnv !== "development") throw new InternalError("The console email adapter is for local development only");
    return new DevConsoleEmailAdapter(inner, print);
  }

  async send(message: EmailMessage): Promise<{ readonly id: string }> {
    this.print(`[dev email] to ${maskEmail(message.to)} | ${message.subject}\n${message.text}`);
    return this.inner.send(message);
  }
}

/**
 * Wraps `inner` with console printing in development and returns it unchanged everywhere else.
 * The composition root uses this, so the environment check lives in one place.
 */
export function withDevConsole(appEnv: AppEnv, inner: EmailAdapter, print: (line: string) => void): EmailAdapter {
  return appEnv === "development" ? DevConsoleEmailAdapter.create(appEnv, inner, print) : inner;
}
