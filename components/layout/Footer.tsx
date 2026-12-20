import Link from "next/link";
import { Facebook, Instagram, Youtube } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { TikTokIcon } from "@/components/ui/TikTokIcon";
import type { FormAction } from "@/components/ui/form-parts";
import { NewsletterForm, type LoadHumanCheck } from "@/features/newsletter";
import type { SocialNetwork, SocialProfile } from "@/shared/schemas/settings";

const heading = "mb-2 text-[11px] uppercase tracking-[0.3em] text-ivory";
const link = "inline-flex min-h-8 items-center hover:text-ivory hover:underline";
const socialLink = "grid h-10 w-10 place-items-center hover:text-ivory";

const SHOP = [["Personalised frames", "/collections/personalised"], ["Wall art", "/collections/wall-art"], ["New arrivals", "/collections/new-arrivals"], ["Special offers", "/collections/special-offers"]] as const;
const HELP = [["How it works", "/pages/how-it-works"], ["Frame size guide", "/pages/size-guide"], ["Photo tips", "/pages/photo-tips"], ["Delivery", "/pages/shipping"], ["Contact us", "/pages/contact"]] as const;

const SOCIAL: Readonly<Record<SocialNetwork, { readonly label: string; readonly icon: React.ReactNode }>> = {
  facebook: { label: "Facebook", icon: <Facebook size={18} strokeWidth={1.5} aria-hidden /> },
  instagram: { label: "Instagram", icon: <Instagram size={18} strokeWidth={1.5} aria-hidden /> },
  tiktok: { label: "TikTok", icon: <TikTokIcon size={17} /> },
  youtube: { label: "YouTube", icon: <Youtube size={20} strokeWidth={1.5} aria-hidden /> },
};

/** Contact and social links come from the owner's settings, through the store layout. */
export function Footer({ email, phone, whatsapp, social, subscribe, loadCheck }: { email: string; phone: string; whatsapp: string; social: readonly SocialProfile[]; subscribe: FormAction; loadCheck: LoadHumanCheck }) {
  return (
    <footer className="bg-ink text-sm text-line">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-12 px-6 pb-12 pt-16 md:px-10 md:pt-20 lg:grid-cols-12">
        <div className="col-span-2 lg:col-span-4">
          <Logo light className="!items-start" />
          <p className="mt-3 max-w-[300px] leading-relaxed">Personalised photo frames and wall art, designed and framed by hand in Sri Lanka.</p>
          {social.length > 0 && (
            <ul className="-ml-2.5 mt-3 flex gap-1">
              {social.map(({ network, url }) => (
                <li key={network}><a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Secret Life on ${SOCIAL[network].label}`} className={socialLink}>{SOCIAL[network].icon}</a></li>
              ))}
            </ul>
          )}
        </div>
        <FooterCol title="Shop" links={SHOP} />
        <FooterCol title="Help" links={HELP} />
        <div className="col-span-2 lg:col-span-4">
          <h2 className={heading}>Contact</h2>
          <ul>
            <li><a href={`mailto:${email}`} className={link}>{email}</a></li>
            <li><a href={whatsapp} target="_blank" rel="noopener noreferrer" className={link}>WhatsApp {phone}</a></li>
          </ul>
          <NewsletterForm subscribe={subscribe} loadCheck={loadCheck} />
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-6 pb-8 md:px-10">
        <div className="flex flex-wrap justify-between gap-3 border-t border-ivory/15 pt-5 text-xs">
          <p className="flex min-h-8 items-center">© {new Date().getFullYear()} Secret Life</p>
          <p className="flex items-center gap-2"><Link href="/pages/privacy" className={link}>Privacy</Link><span aria-hidden>·</span><Link href="/pages/terms" className={link}>Terms</Link></p>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: readonly (readonly [string, string])[] }) {
  return (
    <nav aria-label={title} className="lg:col-span-2">
      <h2 className={heading}>{title}</h2>
      <ul>{links.map(([label, href]) => <li key={href}><Link href={href} className={link}>{label}</Link></li>)}</ul>
    </nav>
  );
}
