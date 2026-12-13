// WhatsApp "click to chat" links (wa.me). Client-safe.

/**
 * `https://wa.me/<number>?text=<message>`: the number in international format without `+` or
 * spaces, the text URL-encoded (spaces, newlines and emoji included).
 */
export function whatsappLink(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, "");
  return text ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : `https://wa.me/${digits}`;
}
