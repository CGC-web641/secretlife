import { describe, expect, it } from "vitest";
import { staffWhatsappAction, whatsappLink, whatsappNumber, WHATSAPP_TEMPLATES } from "@/shared/whatsapp";

const decoded = (href: string): string => decodeURIComponent(href.split("?text=")[1] ?? "");

describe("WhatsApp links", () => {
  it.each([["+94771234567", "94771234567"], ["94771234567", "94771234567"], ["0771234567", "94771234567"], ["077 123 4567", "94771234567"], ["+94 77-123-4567", "94771234567"]])(
    "turns %s into wa.me's %s",
    (phone, number) => expect(whatsappNumber(phone)).toBe(number),
  );

  it("builds https://wa.me/<number>?text=<encoded>", () => {
    expect(whatsappLink("+94771234567", "Hi & bye?")).toBe("https://wa.me/94771234567?text=Hi%20%26%20bye%3F");
    expect(whatsappLink("+94771234567")).toBe("https://wa.me/94771234567");
  });

  it("encodes Sinhala, Tamil, emoji and newlines as UTF-8 and decodes back unchanged", () => {
    const text = "ආයුබෝවන් 🙏\nவணக்கம் 💕";
    const href = whatsappLink("+94771234567", text);
    expect(href).toMatch(/^https:\/\/wa\.me\/94771234567\?text=[A-Za-z0-9%\-_.!~*'()]+$/);
    expect(decoded(href)).toBe(text);
  });
});

describe("studio templates", () => {
  const order = { number: "SL2051", stage: "designing", paymentMethod: "card", paymentStatus: "paid", customer: { name: "Nethmi Perera", phone: "+94771234567" }, shipment: null };

  it("puts the proof link after the designer's message", () => {
    expect(WHATSAPP_TEMPLATES.proofSent({ message: "Here's your proof", link: "https://x.test/proof/t" })).toBe("Here's your proof\n\nhttps://x.test/proof/t");
  });

  it("sends tracking details once shipped", () => {
    expect(decoded(staffWhatsappAction({ ...order, stage: "ready_to_ship" }).href)).toContain("#SL2051 is ready. It will be handed to our courier within the next 2–3 days.");
    const action = staffWhatsappAction({ ...order, stage: "shipped", shipment: { courier: "Koombiyo", tracking: "KB123456", trackingUrl: "https://k.test/KB123456" } });
    expect(action.label).toBe("WhatsApp tracking details");
    expect(decoded(action.href)).toContain("on its way with Koombiyo");
    expect(decoded(action.href)).toContain("KB123456\nhttps://k.test/KB123456");
  });

  it("reminds about an unpaid bank transfer (no cash-on-delivery template)", () => {
    const action = staffWhatsappAction({ ...order, stage: "awaiting_payment", paymentMethod: "bank", paymentStatus: "pending" });
    expect(action.label).toBe("WhatsApp payment reminder");
    expect(decoded(action.href)).toContain("haven't received your bank transfer");
    expect(Object.keys(WHATSAPP_TEMPLATES).some((key) => /cod|cash/i.test(key))).toBe(false);
  });

  it("otherwise opens a greeting with the first name and order number", () => {
    expect(decoded(staffWhatsappAction(order).href)).toBe("Hi Nethmi, this is Secret Life about your order #SL2051.");
  });
});
