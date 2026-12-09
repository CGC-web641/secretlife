import "server-only";
import type { EmailAdapter, EmailMessage } from "@/server/adapters/email/types";

/** Records emails instead of sending them (tests, local dev). Honours idempotency keys like Resend. */
export class MemoryEmailAdapter implements EmailAdapter {
  readonly sent: EmailMessage[] = [];
  private readonly byKey = new Map<string, string>();

  async send(message: EmailMessage): Promise<{ readonly id: string }> {
    const existing = message.idempotencyKey ? this.byKey.get(message.idempotencyKey) : undefined;
    if (existing) return { id: existing };
    this.sent.push(message);
    const id = `mem_${this.sent.length}`;
    if (message.idempotencyKey) this.byKey.set(message.idempotencyKey, id);
    return { id };
  }
}
