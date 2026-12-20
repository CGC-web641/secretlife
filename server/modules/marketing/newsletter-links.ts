import "server-only";
import { timingSafeEqual } from "@/server/lib/crypto";
import type { Hmac } from "@/server/lib/hmac";

/** Who an email went to: a newsletter subscriber or a customer account. */
export type RecipientKind = "subscriber" | "customer";
export interface Recipient {
  readonly kind: RecipientKind;
  readonly id: string;
}

const CODES: Readonly<Record<RecipientKind, string>> = { subscriber: "s", customer: "c" };
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const UNSUBSCRIBE = new RegExp(`^([sc])\\.(${UUID})\\.([0-9a-f]{64})$`);
const CONFIRM = new RegExp(`^(${UUID})\\.(\\d{1,15})\\.([0-9a-f]{64})$`);

/**
 * Signed links in marketing emails. The address never appears in a link, and no token is stored: a
 * token is the recipient's id plus an HMAC (AUTH_SECRET), so it can't be made for someone else.
 */
export class NewsletterLinks {
  constructor(private readonly d: { readonly hmac: Hmac; readonly appUrl: string }) {}

  async confirmUrl(id: string, requestedAt: Date): Promise<string> {
    const at = String(requestedAt.getTime());
    return `${this.d.appUrl}/newsletter/confirm/${id}.${at}.${await this.sign("confirm", id, at)}`;
  }

  /** The request a confirmation token was issued for, or null when it isn't ours. */
  async readConfirm(token: string): Promise<{ readonly id: string; readonly requestedAt: number } | null> {
    const [, id, at, mac] = CONFIRM.exec(token) ?? [];
    if (!id || !at || !mac || !timingSafeEqual(mac, await this.sign("confirm", id, at))) return null;
    return { id, requestedAt: Number(at) };
  }

  /** The page with the Unsubscribe button, and the address mail apps post to (RFC 8058). */
  async unsubscribeUrls({ kind, id }: Recipient): Promise<{ readonly page: string; readonly oneClick: string }> {
    const token = `${CODES[kind]}.${id}.${await this.sign("unsubscribe", kind, id)}`;
    return { page: `${this.d.appUrl}/newsletter/unsubscribe/${token}`, oneClick: `${this.d.appUrl}/api/newsletter/unsubscribe/${token}` };
  }

  /** Who an unsubscribe token belongs to, or null when it isn't ours. */
  async readUnsubscribe(token: string): Promise<Recipient | null> {
    const [, code, id, mac] = UNSUBSCRIBE.exec(token) ?? [];
    if (!id || !mac) return null;
    const kind: RecipientKind = code === CODES.customer ? "customer" : "subscriber";
    return timingSafeEqual(mac, await this.sign("unsubscribe", kind, id)) ? { kind, id } : null;
  }

  private sign(purpose: string, ...parts: readonly string[]): Promise<string> {
    return this.d.hmac.hex(["newsletter", purpose, ...parts].join(":"));
  }
}
