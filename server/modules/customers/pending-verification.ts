import "server-only";
import { z } from "zod";
import type { Clock } from "@/server/adapters/clock";
import type { SecretBox } from "@/server/lib/secret-box";
import type { OtpPurpose } from "./domain/otp";

/** How long the browser remembers which email a code was sent to. */
export const PENDING_TTL_MS = 30 * 60_000;
const CONTEXT = "customer-pending";

const Payload = z.strictObject({
  email: z.email(),
  purpose: z.enum(["verify_email", "reset_password"]),
  exp: z.number().int(),
  sent: z.number().int(),
});

export type PendingPurpose = Extract<OtpPurpose, "verify_email" | "reset_password">;

export interface Pending {
  readonly email: string;
  readonly purpose: PendingPurpose;
}

export interface OpenedPending extends Pending {
  /** When the last code was requested on this browser: the resend cooldown counts from here. */
  readonly sentAt: Date;
}

/**
 * The "code sent to …" state between screens (sign-up → verify, forgot → reset), kept in an
 * encrypted cookie so the email never appears in a URL, a form field or a log. The ticket alone
 * grants nothing: the customer still needs the code from their inbox.
 */
export class PendingVerification {
  /** Reads the box when used, so building the module never needs the encryption key. */
  constructor(private readonly d: { readonly secretBox: SecretBox; readonly clock: Clock }) {}

  seal(pending: Pending): Promise<string> {
    const sent = this.d.clock.now().getTime();
    const payload = { email: pending.email, purpose: pending.purpose, exp: sent + PENDING_TTL_MS, sent };
    return this.d.secretBox.encrypt(JSON.stringify(payload), CONTEXT);
  }

  /** The pending state, or null when the ticket is missing, tampered with, expired or for another purpose. */
  async open(ticket: string | undefined, purpose: PendingPurpose): Promise<OpenedPending | null> {
    if (!ticket) return null;
    let raw: unknown;
    try {
      raw = JSON.parse(await this.d.secretBox.decrypt(ticket, CONTEXT));
    } catch {
      return null;
    }
    const parsed = Payload.safeParse(raw);
    if (!parsed.success || parsed.data.purpose !== purpose) return null;
    if (this.d.clock.now().getTime() >= parsed.data.exp) return null;
    return { email: parsed.data.email, purpose: parsed.data.purpose, sentAt: new Date(parsed.data.sent) };
  }
}
