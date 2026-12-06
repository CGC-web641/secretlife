import type { Metadata } from "next";
import { notFound } from "next/navigation";

const pages: Record<string, { title: string; body: string }> = {
  "how-it-works": { title: "How It Works", body: "1. Choose a frame, size and colour, and upload your photos. 2. Our designer edits your photos and sends a digital proof within 24 hours. 3. Approve the proof or request changes — two revisions are free. 4. We print on premium paper, frame by hand and deliver island-wide." },
  "size-guide": { title: "Frame Size Guide", body: "Small (6 × 8 in) for desks, A4 (8.3 × 11.7 in) and Medium (12 × 16 in) for shelves and small walls, A3 and Large (16 × 20 in) for feature walls, and Statement (20 × 30 in) for living rooms. Use the size guide on any product page to see the sizes to scale." },
  "photo-tips": { title: "Photo Tips", body: "Upload the original photo from your phone or camera — not a screenshot or a WhatsApp-forwarded copy. Choose well-lit photos with faces in focus. For Large and Statement sizes, photos of at least 3000px on the long side work best." },
  shipping: { title: "Shipping & Delivery", body: "Personalised frames are printed within 2–3 days of proof approval, then delivered island-wide within 2–4 working days. A flat Rs 400 delivery fee applies, with free delivery on orders over Rs 12,000." },
  contact: { title: "Contact Us", body: "Message us on WhatsApp or Facebook — we usually reply within a few hours." },
};
type Props = { params: Promise<{ slug: string }> };
export const generateStaticParams = () => Object.keys(pages).map((slug) => ({ slug }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = pages[(await params).slug];
  return p ? { title: p.title, description: p.body.slice(0, 155) } : {};
}
export default async function InfoPage({ params }: Props) {
  const p = pages[(await params).slug];
  if (!p) notFound();
  return (
    <section className="mx-auto max-w-2xl px-4 py-16 text-center">
      <h1 className="h-display text-2xl">{p.title}</h1>
      <p className="mt-6 text-sm leading-7 text-neutral-600">{p.body}</p>
    </section>
  );
}
