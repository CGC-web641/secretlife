import Link from "next/link";
import { Facebook, Instagram, MessageCircle } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { NewsletterForm } from "@/features/newsletter";

// Dark footer: white text; blush (#E8505B) on ink is 4.9:1, so hovers stay readable.
const social = "grid h-10 w-10 place-items-center text-white hover:text-blush";

export function Footer() {
  return (
    <footer className="mt-24 bg-ink text-white">
      <div className="mx-auto grid max-w-7xl gap-12 px-6 py-16 sm:grid-cols-2 md:grid-cols-4 md:px-8">
        <div><Logo light /><p className="mt-6 text-sm leading-relaxed text-white/80">Your photos, lovingly edited, printed and framed for every chapter of your story.</p></div>
        <FooterCol title="Shop" links={[["Personalised Frames", "/collections/personalised"], ["Wall Art", "/collections/wall-art"], ["New Arrivals", "/collections/new-arrivals"], ["Special Offers", "/collections/special-offers"]]} />
        <FooterCol title="Help" links={[["How It Works", "/pages/how-it-works"], ["Frame Size Guide", "/pages/size-guide"], ["Photo Tips", "/pages/photo-tips"], ["Shipping & Delivery", "/pages/shipping"], ["Contact Us", "/pages/contact"]]} />
        <div>
          <h2 className="eyebrow mb-5 text-white">Join the secret</h2>
          <p className="text-sm text-white/80">Get occasion reminders and exclusive offers.</p>
          <NewsletterForm />
          <div className="-ml-2.5 mt-5 flex gap-1">
            <a href="https://www.facebook.com/" aria-label="Secret Life on Facebook" className={social}><Facebook size={18} /></a>
            <a href="https://www.instagram.com/" aria-label="Secret Life on Instagram" className={social}><Instagram size={18} /></a>
            <a href="https://wa.me/94770000000" aria-label="Chat with Secret Life on WhatsApp" className={social}><MessageCircle size={18} /></a>
          </div>
        </div>
      </div>
      <div className="border-t border-white/15 py-6 text-center text-[11px] uppercase tracking-[0.2em] text-white/70">© {new Date().getFullYear()} Secret Life. All rights reserved.</div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <nav aria-label={title}>
      <h2 className="eyebrow mb-2 text-white">{title}</h2>
      <ul className="text-sm text-white/80">{links.map(([l, h]) => <li key={h}><Link href={h} className="inline-flex min-h-10 items-center hover:text-white hover:underline">{l}</Link></li>)}</ul>
    </nav>
  );
}
