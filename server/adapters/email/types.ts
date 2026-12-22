import "server-only";

export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly replyTo?: string;
  /** Same key, same email: lets outbox retries avoid duplicates. */
  readonly idempotencyKey?: string;
  /** Marketing emails: the https address mail apps post to for one-click unsubscribe (RFC 8058). */
  readonly unsubscribeUrl?: string;
}

export interface EmailAdapter {
  /** Sends one email. Throws on failure so the outbox can retry. */
  send(message: EmailMessage): Promise<{ readonly id: string }>;
}
