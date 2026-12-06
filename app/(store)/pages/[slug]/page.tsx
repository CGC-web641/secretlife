import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

type Page = { title: string; description: string; steps?: string[]; body: string[] };

const pages: Record<string, Page> = {
  "how-it-works": {
    title: "How It Works",
    description: "How Secret Life personalised photo frames are made: upload your photos, approve a free digital proof, then we print, frame and deliver island-wide.",
    steps: [
      "Choose a frame, size and colour, and upload your photos.",
      "Our designer edits your photos and sends a digital proof within 24 hours.",
      "Approve the proof or ask for changes. Two revisions are free.",
      "We print on premium paper, frame by hand and deliver island-wide.",
    ],
    body: ["Nothing is printed until you approve your proof, so you always know exactly what you will receive."],
  },
  "size-guide": {
    title: "Frame Size Guide",
    description: "Frame sizes from Small (6 × 8 in) to Statement (20 × 30 in), and where each one works best in your home.",
    body: [
      "Small (6 × 8 in) suits desks and bedside tables. A4 (8.3 × 11.7 in) and Medium (12 × 16 in) suit shelves and small walls.",
      "A3 (11.7 × 16.5 in) and Large (16 × 20 in) work as feature-wall pieces, and Statement (20 × 30 in) fills a living-room wall.",
      "Open the size guide on any product page to see every size drawn to scale next to a person.",
    ],
  },
  "photo-tips": {
    title: "Photo Tips",
    description: "How to choose photos that print beautifully: use originals, good light and sharp faces, especially for large frames.",
    body: [
      "Upload the original photo from your phone or camera, not a screenshot or a copy forwarded on WhatsApp, which loses detail.",
      "Choose well-lit photos with faces in focus. For Large and Statement sizes, photos of at least 3000 px on the long side work best.",
      "Not sure about a photo? Upload it anyway. Our designer will tell you if it is too low-resolution for the size you chose.",
    ],
  },
  shipping: {
    title: "Shipping & Delivery",
    description: "Island-wide delivery in Sri Lanka within 2–4 working days of printing. Rs 400 delivery fee, free on orders over Rs 12,000.",
    body: [
      "Personalised frames are printed within 2–3 days of proof approval, then delivered island-wide within 2–4 working days.",
      "A flat Rs 400 delivery fee applies, with free delivery on orders over Rs 12,000. Cash on delivery is available.",
      "Need it by a specific date? Tell us the occasion and date at checkout and we will plan around it.",
    ],
  },
  contact: {
    title: "Contact Us",
    description: "Questions about a frame, a proof or your order? Message Secret Life on WhatsApp or Facebook.",
    body: ["Message us on WhatsApp or Facebook. We usually reply within a few hours."],
  },
};

type Props = { params: Promise<{ slug: string }> };
export const generateStaticParams = () => Object.keys(pages).map((slug) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = pages[slug];
  return p ? { title: p.title, description: p.description, alternates: { canonical: `/pages/${slug}` } } : {};
}

export default async function InfoPage({ params }: Props) {
  const { slug } = await params;
  const p = pages[slug];
  if (!p) notFound();
  return (
    <article className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="h-display text-center text-2xl">{p.title}</h1>
      {p.steps && (
        <ol className="mt-10 space-y-4">
          {p.steps.map((s, i) => (
            <li key={s} className="flex gap-4 text-sm leading-7 text-neutral-700">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-ink/30 text-xs" aria-hidden>{i + 1}</span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-8 space-y-4 text-sm leading-7 text-neutral-700">
        {p.body.map((b) => <p key={b}>{b}</p>)}
      </div>
      {slug === "contact" && (
        <div className="mt-10 flex flex-wrap gap-3">
          <a href="https://wa.me/94770000000" className="btn-primary">Chat on WhatsApp</a>
          <a href="https://www.facebook.com/" className="btn-outline">Message on Facebook</a>
        </div>
      )}
      <p className="mt-12 text-center"><Link href="/collections/personalised" className="text-xs uppercase tracking-[0.2em] link-underline">Browse personalised frames</Link></p>
    </article>
  );
}
