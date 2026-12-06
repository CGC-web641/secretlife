import type { Metadata } from "next";
import Link from "next/link";
import { Check, Wand2, MessageCircleHeart, Printer, Truck } from "lucide-react";

export const metadata: Metadata = { title: "Order confirmed", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ order?: string; email?: string }> };

const NEXT = [
  { icon: Check, title: "Order & photos received", text: "We've got everything we need.", done: true },
  { icon: Wand2, title: "Design", text: "Our designer starts editing your photos." },
  { icon: MessageCircleHeart, title: "Your proof", text: "We'll send a digital proof within 24 hours on WhatsApp / email." },
  { icon: Printer, title: "Print & frame", text: "Printed and framed 2–3 days after you approve." },
  { icon: Truck, title: "Delivery", text: "Island-wide delivery in 2–4 working days." },
];

export default async function SuccessPage({ searchParams }: Props) {
  const { order = "SL2052" } = await searchParams;
  return (
    <section className="mx-auto max-w-2xl px-4 py-16 text-center">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-sage-soft text-sage-deep"><Check size={28} /></div>
      <p className="eyebrow mt-6">Order #{order.replace(/[^A-Za-z0-9-]/g, "").slice(0, 20)}</p>
      <h1 className="mt-3 font-serif text-4xl italic">Thank you — your memories are in good hands</h1>
      <p className="mt-4 text-sm text-neutral-700">A confirmation has been sent to your email. Nothing is printed until you approve your proof.</p>
      <ol className="mx-auto mt-12 max-w-md space-y-0 text-left">
        {NEXT.map(({ icon: Icon, title, text, done }, i) => (
          <li key={title} className="relative flex gap-4 pb-8 last:pb-0">
            {i < NEXT.length - 1 && <span className="absolute left-5 top-10 h-full w-px bg-neutral-200" aria-hidden />}
            <span aria-hidden className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-full border ${done ? "border-sage-deep bg-sage-deep text-white" : "border-neutral-300 bg-white text-neutral-500"}`}><Icon size={17} /></span>
            <div className="pt-1.5"><p className="text-xs uppercase tracking-[0.2em]">{title}</p><p className="mt-1 text-sm text-neutral-700">{text}</p></div>
          </li>
        ))}
      </ol>
      <div className="mt-12 flex flex-wrap justify-center gap-3">
        <Link href="/" className="btn-primary">Continue shopping</Link>
        <a href="https://wa.me/94770000000" className="btn-outline">Chat on WhatsApp</a>
      </div>
    </section>
  );
}
