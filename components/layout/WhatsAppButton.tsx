import { MessageCircle } from "lucide-react";
import { WHATSAPP_URL } from "@/lib/site";
export function WhatsAppButton() {
  return (
    <aside aria-label="WhatsApp chat">
    <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" aria-label="Chat with Secret Life on WhatsApp"
      className="fixed bottom-6 right-6 z-30 grid h-14 w-14 place-items-center rounded-full bg-[#25D366] text-white shadow-lg hover:scale-105 transition">
      <MessageCircle size={26} />
    </a>
    </aside>
  );
}
