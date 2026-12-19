import { WhatsAppIcon } from "@/components/ui/WhatsAppIcon";

/** The floating chat button, on every screen size, in WhatsApp's own green so it is recognised at once. */
export function WhatsAppButton({ href }: { href: string }) {
  return (
    <aside aria-label="WhatsApp chat">
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label="Chat with Secret Life on WhatsApp"
        className="fixed bottom-6 right-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-[#25D366] text-white shadow-lg transition hover:scale-105 md:right-6">
        <WhatsAppIcon size={30} />
      </a>
    </aside>
  );
}
