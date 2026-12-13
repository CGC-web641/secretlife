import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Wand2, MessageCircleHeart, Printer, Truck } from "lucide-react";
import { loadOrderForCustomer } from "@/server/http/checkout-page";
import { formatLkr } from "@/shared/format";
import { WHATSAPP_URL } from "@/lib/site";

export const metadata: Metadata = { title: "Order confirmed", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Props = { searchParams: Promise<{ order?: string }> };

const NEXT = [
  { icon: Check, title: "Order & photos received", text: "We've got everything we need.", done: true },
  { icon: Wand2, title: "Design", text: "Our designer starts editing your photos." },
  { icon: MessageCircleHeart, title: "Your proof", text: "We'll send a digital proof within 24 hours on WhatsApp / email." },
  { icon: Printer, title: "Print & frame", text: "Printed and framed 2–3 days after you approve." },
  { icon: Truck, title: "Delivery", text: "Island-wide delivery in 2–4 working days." },
];

/** Only the signed-in owner sees an order here; any other number is a 404 (prompt 07). */
export default async function SuccessPage({ searchParams }: Props) {
  const number = String((await searchParams).order ?? "");
  if (!/^SL[0-9]{1,10}$/.test(number)) notFound();
  const order = await loadOrderForCustomer(`/checkout/success?order=${number}`, number);
  if (!order) notFound();
  return (
    <section className="mx-auto max-w-2xl px-4 py-16 text-center">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-sage-soft text-sage-deep"><Check size={28} /></div>
      <p className="eyebrow mt-6">Order #{order.number}</p>
      <h1 className="mt-3 font-serif text-4xl italic">Thank you — your memories are in good hands</h1>
      <p className="mt-4 text-sm text-neutral-700">A confirmation has been sent to your email. Nothing is printed until you approve your proof.</p>
      {order.bank && (
        <div className="mx-auto mt-10 max-w-md border p-5 text-left text-sm">
          <h2 className="text-xs uppercase tracking-[0.2em]">Bank transfer details</h2>
          <p className="mt-2 text-neutral-700">Transfer <b>{formatLkr(order.totals.totalCents)}</b> within 72 hours, then upload your slip.</p>
          <dl className="mt-3 grid grid-cols-[120px_1fr] gap-x-2 gap-y-1">
            <dt className="text-neutral-600">Bank</dt><dd>{order.bank.bank}, {order.bank.branch}</dd>
            <dt className="text-neutral-600">Account name</dt><dd>{order.bank.accountName}</dd>
            <dt className="text-neutral-600">Account no.</dt><dd>{order.bank.accountNumber}</dd>
            <dt className="text-neutral-600">Reference</dt><dd>{order.bank.reference}</dd>
          </dl>
          <Link href={`/account/orders/${order.number}?upload=slip`} className="btn-primary mt-4 inline-block">Upload payment slip</Link>
        </div>
      )}
      {order.paymentMethod === "cod" && <p className="mt-6 text-sm text-neutral-700">We&apos;ll call you to confirm your order before we start the design.</p>}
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
        <Link href={`/account/orders/${order.number}`} className="btn-primary">View your order</Link>
        <Link href="/" className="btn-outline">Continue shopping</Link>
        <a href={WHATSAPP_URL} className="btn-outline">Chat on WhatsApp</a>
      </div>
    </section>
  );
}
