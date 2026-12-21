// WhatsApp "click to chat" links (wa.me) and the studio's pre-filled messages. Client-safe.

/**
 * The number as wa.me wants it: international digits without `+`, spaces or dashes. Accepts
 * E.164 (`+94771234567`), `94771234567` and the local form `0771234567` (Sri Lanka).
 */
export function whatsappNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return /^0\d{9}$/.test(digits) ? `94${digits.slice(1)}` : digits;
}

/**
 * `https://wa.me/<number>?text=<message>`: the text URL-encoded as UTF-8 (spaces, newlines,
 * emoji, Sinhala and Tamil included).
 */
export function whatsappLink(phone: string, text?: string): string {
  const number = whatsappNumber(phone);
  return text ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : `https://wa.me/${number}`;
}

const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/** Pre-filled studio messages (prompt 11). Cash on delivery was removed, so there is no COD follow-up. */
export const WHATSAPP_TEMPLATES = {
  /** The designer's own message, then the proof link. */
  proofSent: (v: { readonly message: string; readonly link: string }): string => `${v.message}\n\n${v.link}`,
  ready: (v: { readonly name: string; readonly number: string }): string =>
    `Hi ${firstName(v.name)}! Your Secret Life order #${v.number} is ready. It will be handed to our courier within the next 2–3 days.`,
  shipped: (v: { readonly name: string; readonly number: string; readonly courier: string; readonly tracking: string; readonly trackingUrl: string | null }): string =>
    `Hi ${firstName(v.name)}! Your Secret Life order #${v.number} is on its way with ${v.courier} 💕\nTracking number: ${v.tracking}${v.trackingUrl ? `\n${v.trackingUrl}` : ""}`,
  bankPaymentReminder: (v: { readonly name: string; readonly number: string }): string =>
    `Hi ${firstName(v.name)}, this is Secret Life about order #${v.number}. We haven't received your bank transfer yet. You can upload the slip on your order page, or reply here if you need our bank details. Thank you!`,
  general: (v: { readonly name: string; readonly number: string }): string => `Hi ${firstName(v.name)}, this is Secret Life about your order #${v.number}.`,
} as const;

export interface StaffWhatsappOrder {
  readonly number: string;
  readonly stage: string;
  readonly paymentMethod: string;
  readonly paymentStatus: string;
  readonly customer: { readonly name: string; readonly phone: string };
  readonly shipment: { readonly courier: string; readonly tracking: string; readonly trackingUrl?: string | null } | null;
}

/** The order card's WhatsApp button: the message that fits the order's state. */
export function staffWhatsappAction(order: StaffWhatsappOrder): { readonly label: string; readonly href: string } {
  const who = { name: order.customer.name, number: order.number };
  if (order.stage === "shipped" && order.shipment) {
    const text = WHATSAPP_TEMPLATES.shipped({ ...who, courier: order.shipment.courier, tracking: order.shipment.tracking, trackingUrl: order.shipment.trackingUrl ?? null });
    return { label: "WhatsApp tracking details", href: whatsappLink(order.customer.phone, text) };
  }
  if (order.stage === "ready_to_ship") {
    return { label: "WhatsApp that it's ready", href: whatsappLink(order.customer.phone, WHATSAPP_TEMPLATES.ready(who)) };
  }
  if (order.paymentMethod === "bank" && order.paymentStatus === "pending") {
    return { label: "WhatsApp payment reminder", href: whatsappLink(order.customer.phone, WHATSAPP_TEMPLATES.bankPaymentReminder(who)) };
  }
  return { label: "WhatsApp customer", href: whatsappLink(order.customer.phone, WHATSAPP_TEMPLATES.general(who)) };
}
