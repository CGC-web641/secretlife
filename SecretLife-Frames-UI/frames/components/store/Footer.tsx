import Link from "next/link";
import { Facebook, Instagram, MessageCircle } from "lucide-react";
import { Logo } from "./Logo";

export function Footer() {
  return (
    <footer className="mt-24 border-t bg-cream">
      <div className="mx-auto grid max-w-7xl gap-12 px-6 py-16 md:grid-cols-4 md:px-8">
        <div className="md:col-span-1"><Logo /><p className="mt-6 text-sm text-neutral-600 leading-relaxed">Your photos, lovingly edited, printed and framed — for every chapter of your story.</p></div>
        <FooterCol title="Shop" links={[["Personalised Frames", "/collections/personalised"], ["Wall Art", "/collections/wall-art"], ["New Arrivals", "/collections/new-arrivals"], ["Special Offers", "/collections/special-offers"]]} />
        <FooterCol title="Help" links={[["How It Works", "/pages/how-it-works"], ["Frame Size Guide", "/pages/size-guide"], ["Photo Tips", "/pages/photo-tips"], ["Shipping & Delivery", "/pages/shipping"], ["Contact Us", "/pages/contact"]]} />
        <div>
          <h3 className="eyebrow mb-5 text-ink">Join the secret</h3>
          <p className="text-sm text-neutral-600">Get occasion reminders and exclusive offers.</p>
          <form className="mt-4 flex border-b border-ink">
            <label htmlFor="nl" className="sr-only">Email</label>
            <input id="nl" type="email" placeholder="Your email" className="flex-1 bg-transparent py-2 text-sm outline-none" />
            <button className="text-xs uppercase tracking-[0.2em]">Subscribe</button>
          </form>
          <div className="mt-6 flex gap-4">
            <a href="https://www.facebook.com/" aria-label="Facebook"><Facebook size={18} /></a>
            <a href="https://www.instagram.com/" aria-label="Instagram"><Instagram size={18} /></a>
            <a href="https://wa.me/94770000000" aria-label="WhatsApp"><MessageCircle size={18} /></a>
          </div>
        </div>
      </div>
      <div className="border-t py-6 text-center text-[11px] uppercase tracking-[0.2em] text-neutral-500">© {new Date().getFullYear()} Secret Life. All rights reserved.</div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <h3 className="eyebrow mb-5 text-ink">{title}</h3>
      <ul className="space-y-3 text-sm text-neutral-600">{links.map(([l, h]) => <li key={h}><Link href={h} className="hover:text-ink">{l}</Link></li>)}</ul>
    </div>
  );
}
