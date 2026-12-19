import { MessageSquare } from "lucide-react";

/** The floating chat button on phones. From 768 px up the header's "WhatsApp us" link does this job. */
export function WhatsAppButton({ href }: { href: string }) {
  return (
    <aside aria-label="WhatsApp chat" className="md:hidden">
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label="Chat with Secret Life on WhatsApp"
        className="fixed bottom-6 right-5 z-30 grid h-14 w-14 place-items-center rounded-full border border-ivory/25 bg-ink text-ivory shadow-lg transition hover:bg-burgundy">
        <MessageSquare size={22} strokeWidth={1.5} aria-hidden />
      </a>
    </aside>
  );
}
