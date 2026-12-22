"use client";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import type { AddOnDto } from "@/shared/catalog";
import { SRI_LANKA_DISTRICTS } from "@/shared/districts";
import { formatLkr } from "@/shared/format";
import { daysUntil } from "@/lib/format";
import type { DeliveryField, DeliveryForm } from "./checkout-input";
import { Field } from "./fields";

const OCCASIONS = ["Birthday", "Anniversary", "Graduation", "Wedding", "New baby", "Just because", "Other"];
/** Days before the occasion below which we suggest Express design. */
const EXPRESS_SUGGEST_DAYS = 6;

type ProofVia = "whatsapp" | "email";

interface Props {
  readonly email: string;
  /** The proof channel chosen on step 1. */
  readonly proofVia: ProofVia;
  readonly form: DeliveryForm;
  readonly errors: Partial<Record<DeliveryField, string>>;
  readonly setField: <K extends keyof DeliveryForm>(key: K, value: DeliveryForm[K]) => void;
  readonly today: string;
  readonly addOns: readonly AddOnDto[];
  readonly extras: readonly string[];
  readonly toggleExtra: (id: string) => void;
}

/**
 * Where the proof and the confirmation go. The proof follows the channel chosen on step 1; the
 * order confirmation (with bank details) is always emailed, so the note says so rather than
 * promising it on WhatsApp. Only the last 3 digits of the number are shown.
 */
function ContactNote({ email, proofVia, phone }: { email: string; proofVia: ProofVia; phone: string }) {
  if (proofVia === "email") return <p className="mt-1 text-sm text-stone">We&apos;ll send your confirmation and proof to <b>{email}</b>.</p>;
  const digits = phone.replace(/\D/g, "");
  const number = digits.length >= 3 ? <>the number ending in <b>•••{digits.slice(-3)}</b></> : "your mobile number below";
  return <p className="mt-1 text-sm text-stone">We&apos;ll send your design proof on WhatsApp to {number}. Your order confirmation goes to <b>{email}</b>.</p>;
}

/** Step 2: contact, delivery address, occasion and extras. Pre-filled from the account. */
export function DeliveryStep({ email, proofVia, form, errors, setField, today, addOns, extras, toggleExtra }: Props) {
  const text = (key: DeliveryField) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setField(key, e.target.value),
    error: errors[key] ?? "",
  });
  const days = form.neededBy ? daysUntil(form.neededBy, today) : undefined;
  const chosen = addOns.filter((a) => extras.includes(a.id));
  return (
    <section className="space-y-8">
      <div>
        <h2 className="text-lg">Contact</h2>
        <ContactNote email={email} proofVia={proofVia} phone={form.phone} />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Full name" autoComplete="name" required {...text("contactName")} />
          <Field label="Mobile number (WhatsApp)" type="tel" autoComplete="tel" inputMode="tel" required placeholder="07X XXX XXXX" {...text("phone")} />
        </div>
      </div>
      <div>
        <h2 className="text-lg">Delivery address</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label htmlFor="country" className="mb-1 block text-xs text-stone">Country/Region</label><input id="country" disabled value="Sri Lanka" className="w-full border border-stone/40 bg-ivory px-3 py-3 text-sm text-stone" /></div>
          <div className="sm:col-span-2"><Field label="Address" autoComplete="address-line1" required {...text("address")} /></div>
          <div className="sm:col-span-2"><Field label="Apartment, suite, etc. (optional)" autoComplete="address-line2" {...text("apartment")} /></div>
          <Field label="City" autoComplete="address-level2" required {...text("city")} />
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="district" className="mb-1 block text-xs text-stone">District</label><select id="district" value={form.district} onChange={(e) => setField("district", e.target.value)} className="w-full border border-stone/40 bg-paper px-3 py-3 text-sm outline-none focus:border-ink">{SRI_LANKA_DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></div>
            <Field label="Postal code" autoComplete="postal-code" inputMode="numeric" {...text("postalCode")} />
          </div>
          <label className="flex items-center gap-2 text-sm text-stone sm:col-span-2">
            <input type="checkbox" checked={form.saveAddress} onChange={(e) => setField("saveAddress", e.target.checked)} className="accent-ink" />
            Save this address to my account
          </label>
        </div>
      </div>
      <div>
        <h2 className="text-lg">When do you need it?</h2>
        <p className="mt-1 text-sm text-stone">Tell us the occasion date and we&apos;ll plan design, printing and delivery around it.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="occasion" className="mb-1 block text-xs text-stone">Occasion</label><select id="occasion" value={form.occasion} onChange={(e) => setField("occasion", e.target.value)} className="w-full border border-stone/40 bg-paper px-3 py-3 text-sm outline-none focus:border-ink">{OCCASIONS.map((o) => <option key={o}>{o}</option>)}</select></div>
          <Field label="Needed by (optional)" type="date" min={today} {...text("neededBy")} />
        </div>
        {days !== undefined && days >= 0 && days < EXPRESS_SUGGEST_DAYS && (
          chosen.some((a) => a.code === "express")
            ? <p className="mt-3 flex items-start gap-2 bg-sage-soft p-3 text-sm text-sage-deep" role="status"><CheckCircle2 size={16} className="mt-0.5 shrink-0" />Express design added. We&apos;ll send your proof within 6 hours.</p>
            : <p className="mt-3 flex items-start gap-2 bg-amber-50 p-3 text-sm text-amber-900" role="status"><AlertCircle size={16} className="mt-0.5 shrink-0" /><span>That&apos;s only {days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} away`}. Add <b>Express design</b> below so we can make it in time.</span></p>
        )}
      </div>
      <div>
        <h2 className="text-lg">Extras</h2>
        <div className="mt-4 space-y-3">
          {addOns.map((a) => {
            const on = extras.includes(a.id);
            return (
              <div key={a.id}>
                <label className={`flex cursor-pointer items-center gap-3 border px-4 py-3 ${on ? "border-ink" : "border-stone/40"}`}>
                  <input type="checkbox" checked={on} onChange={() => toggleExtra(a.id)} className="accent-ink" />
                  <span className="flex-1"><span className="block text-sm">{a.name}</span><span className="block text-xs text-stone">{a.description}</span></span>
                  <span className="shrink-0 text-sm">+{formatLkr(a.priceCents)}</span>
                </label>
                {a.code === "giftwrap" && on && (
                  <textarea rows={2} maxLength={300} value={form.giftMessage} onChange={(e) => setField("giftMessage", e.target.value)} aria-label="Message for the handwritten gift card" placeholder="Message for the handwritten card" className="mt-2 w-full border border-stone/40 px-3 py-2.5 text-sm outline-none focus:border-ink" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
