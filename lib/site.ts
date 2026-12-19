export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.secretlife.lk";
/** The shop's WhatsApp chat. TODO(client): the real business number. */
export const WHATSAPP_URL = "https://wa.me/94770000000";

/** The chat link for the number in the owner's settings ("+94 77 …"), or the default when none is set. */
export function whatsappUrl(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : WHATSAPP_URL;
}
