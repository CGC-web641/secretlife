import type { Metadata } from "next";
import { notFound } from "next/navigation";

const pages: Record<string, { title: string; body: string }> = {
  shipping: { title: "Shipping & Delivery", body: "We deliver island-wide within 2–4 working days. A flat Rs 400 delivery fee applies, with free delivery on orders over Rs 12,000." },
  returns: { title: "Returns & Exchanges", body: "Exchanges are accepted within 7 days of delivery for unworn items with tags attached. Contact us on WhatsApp to arrange an exchange." },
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
