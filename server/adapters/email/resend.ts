import "server-only";
import { z } from "zod";
import type { EmailAdapter, EmailMessage } from "@/server/adapters/email/types";
import { InternalError } from "@/server/lib/errors";

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const ResendResponseSchema = z.object({ id: z.string().min(1) });

/** Sends email through the Resend HTTP API (plain fetch, so it runs on Workers). */
export class ResendEmailAdapter implements EmailAdapter {
  constructor(
    private readonly config: { readonly apiKey: string; readonly from: string },
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: EmailMessage): Promise<{ readonly id: string }> {
    const headers = new Headers({
      Authorization: `Bearer ${this.config.apiKey}`,
      "Content-Type": "application/json",
    });
    if (message.idempotencyKey) headers.set("Idempotency-Key", message.idempotencyKey);
    const response = await this.fetchFn(RESEND_ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify({
        from: this.config.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        ...(message.unsubscribeUrl
          ? { headers: { "List-Unsubscribe": `<${message.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
          : {}),
      }),
    });
    if (!response.ok) throw new InternalError(`Resend responded with HTTP ${response.status}`);
    const parsed = ResendResponseSchema.safeParse(await response.json());
    if (!parsed.success) throw new InternalError("Resend returned an unexpected response");
    return { id: parsed.data.id };
  }
}
