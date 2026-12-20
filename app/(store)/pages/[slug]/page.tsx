import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { seoPages } from "@/server/http/seo-pages";
import { whatsappLink } from "@/shared/whatsapp";
import { INFO_PAGES } from "@/features/info-pages";
import { pageMeta } from "@/server/modules/seo";

type Props = { params: Promise<{ slug: string }> };
export const generateStaticParams = () => Object.keys(INFO_PAGES).map((slug) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = INFO_PAGES[slug];
  if (!p) return {};
  return pageMeta({ slug, title: p.title, description: p.description, ...(p.draft ? { draft: true } : {}) });
}

export default async function InfoPage({ params }: Props) {
  const { slug } = await params;
  const p = INFO_PAGES[slug];
  if (!p) notFound();
  return (
    <article className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="h-display text-center text-4xl">{p.title}</h1>
      {p.steps && (
        <ol className="mt-10 space-y-4">
          {p.steps.map((s, i) => (
            <li key={s} className="flex gap-4 text-sm leading-7 text-stone">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-ink/30 text-xs" aria-hidden>{i + 1}</span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-8 space-y-4 text-sm leading-7 text-stone">
        {p.body.map((b) => <p key={b}>{b}</p>)}
      </div>
      {slug === "contact" && <ContactLinks />}
      <p className="mt-12 text-center"><Link href="/collections/personalised" className="text-xs uppercase tracking-[0.2em] link-underline">Browse personalised frames</Link></p>
    </article>
  );
}

/** The number and Facebook page from the owner's settings; no Facebook button until a page is set. */
async function ContactLinks() {
  const shop = await seoPages.shop();
  const facebook = shop.socialLinks.find((link) => link.network === "facebook");
  return (
    <div className="mt-10 flex flex-wrap gap-3">
      <a href={whatsappLink(shop.whatsappNumber)} className="btn-primary">Chat on WhatsApp</a>
      {facebook && <a href={facebook.url} className="btn-outline">Message on Facebook</a>}
    </div>
  );
}
