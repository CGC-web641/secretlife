"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { AlertCircle, Banknote, Building2, Check, CheckCircle2, CreditCard, ImageIcon, Pencil } from "lucide-react";
import { missingPhotos, useCart, type CartLine } from "@/features/cart";
import { TEXT_FIELD_LABELS, type AddOnDto, type DeliverySettingsDto } from "@/shared/catalog";
import { formatLkr } from "@/shared/format";
import { localOnlyUploader, PhotoDropzone, UploaderProvider, type UploadedPhoto, type UploadTarget } from "@/features/uploads";
import { daysUntil } from "@/lib/format";
import { useCheckoutQuote, type GetQuote } from "./useCheckoutQuote";

const STEPS = ["Photos & details", "Delivery", "Payment"] as const;
const DISTRICTS = ["Colombo", "Gampaha", "Kalutara", "Kandy", "Matale", "Nuwara Eliya", "Galle", "Matara", "Hambantota", "Jaffna", "Kurunegala", "Puttalam", "Anuradhapura", "Polonnaruwa", "Badulla", "Monaragala", "Ratnapura", "Kegalle", "Trincomalee", "Batticaloa", "Ampara", "Mannar", "Vavuniya", "Mullaitivu", "Kilinochchi"];
const OCCASIONS = ["Birthday", "Anniversary", "Graduation", "Wedding", "New baby", "Just because", "Other"];
/** Days before the occasion below which we suggest Express design. */
const EXPRESS_SUGGEST_DAYS = 6;
/** The slip accepts a PDF too. The local-only uploader doesn't send it, so the owner is a placeholder until prompt 08. */
const SLIP_TARGET: UploadTarget = { purpose: "slip", owner: { type: "cart" } };

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
/** Sri Lankan mobile: 07X XXX XXXX, optionally written as +94 7X XXX XXXX. */
const isMobile = (v: string) => /^(?:\+94|0094|0)7\d{8}$/.test(v.replace(/[\s-]/g, ""));
/** Today's date in the shopper's own time zone, as YYYY-MM-DD (toISOString would give the UTC date). */
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** Format a YYYY-MM-DD date without shifting it by the viewer's time zone. */
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const SAMPLE: CartLine[] = [
  { key: "demo-1", slug: "four-photo-collage-frame", name: "Four-Photo Collage Frame", image: "/placeholders/f-collage-oak.svg", kind: "personalised", sizeLabel: "Large · 16 × 20 in", colourName: "Natural Oak", colourHex: "#c49a6c",
    productId: "demo-product-1", sizeId: "demo-size-large", colourId: "demo-colour-oak", sizePriceCents: 704_700, colourSurchargeCents: 0, discountPct: null, qty: 1, photoSlots: 4, textFields: ["title"], photos: [null, null, null, null], personalisation: { title: "Amma's 60th" } },
  { key: "demo-2", slug: "anniversary-names-frame", name: "Anniversary Names & Date Print", image: "/placeholders/f-names-black.svg", kind: "personalised", sizeLabel: "A4 · 8.3 × 11.7 in", colourName: "Matte Black", colourHex: "#1d1d1d",
    productId: "demo-product-2", sizeId: "demo-size-a4", colourId: "demo-colour-black", sizePriceCents: 279_200, colourSurchargeCents: 0, discountPct: null, qty: 1, photoSlots: 1, textFields: ["names", "date", "message"], photos: [null], personalisation: {} },
  { key: "demo-3", slug: "sage-botanical-print", name: "Sage Botanical Wall Art", image: "/placeholders/a-botanical-oak.svg", kind: "wall_art", sizeLabel: "A4 · 8.3 × 11.7 in", colourName: "Natural Oak", colourHex: "#c49a6c",
    productId: "demo-product-3", sizeId: "demo-size-a4", colourId: "demo-colour-oak", sizePriceCents: 379_000, colourSurchargeCents: 0, discountPct: null, qty: 1, photoSlots: 0, textFields: [], photos: [], personalisation: {} },
];

/** Live add-ons and delivery pricing from the store options service; the order service re-prices on submit. */
export interface CheckoutOptions {
  readonly addOns: readonly AddOnDto[];
  readonly delivery: DeliverySettingsDto;
}

export function CheckoutFlow({ options, getQuote }: { options: CheckoutOptions; getQuote: GetQuote }) {
  const { addOns, delivery } = options;
  const router = useRouter();
  const { lines, update, replaceAll, clear } = useCart();
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const [proofVia, setProofVia] = useState<"whatsapp" | "email">("whatsapp");
  const [form, setForm] = useState({ email: "", phone: "", first: "", last: "", address: "", apartment: "", city: "", district: "Colombo", postal: "", occasion: "Birthday", neededBy: "", giftMessage: "" });
  const [extras, setExtras] = useState<string[]>([]);
  const [payment, setPayment] = useState<"card" | "cod" | "bank">("card");
  const [agree, setAgree] = useState(false);
  const [slip, setSlip] = useState<UploadedPhoto | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const chosen = addOns.filter((a) => extras.includes(a.id));
  const quote = useCheckoutQuote(lines, chosen, delivery, getQuote);
  const { subtotalCents: subtotal, shippingCents: shipping, totalCents: total } = quote.totals;
  const missingTotal = lines.reduce((a, l) => a + missingPhotos(l), 0);
  const uploadedTotal = lines.reduce((a, l) => a + l.photos.filter(Boolean).length, 0);
  const today = localToday();
  const days = form.neededBy ? daysUntil(form.neededBy, today) : undefined;
  const errors = {
    email: !form.email.trim() ? "Required" : !isEmail(form.email) ? "Enter a valid email address" : "",
    phone: !form.phone.trim() ? "Required" : !isMobile(form.phone) ? "Enter a Sri Lankan mobile number, e.g. 077 123 4567" : "",
    first: form.first.trim() ? "" : "Required",
    address: form.address.trim() ? "" : "Required",
    city: form.city.trim() ? "" : "Required",
    neededBy: form.neededBy && form.neededBy < today ? "Choose today or a later date" : "",
  };
  const deliveryValid = Object.values(errors).every((e) => !e);

  const goTo = (s: number) => {
    setTried(false);
    setStep(s);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const next = () => {
    setTried(true);
    const blocked = (step === 0 && missingTotal > 0) || (step === 1 && !deliveryValid);
    if (blocked) {
      // Bring the first problem into view so the shopper sees why they can't continue.
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-error]")?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return;
    }
    goTo(step + 1);
  };
  const placeOrder = () => { clear(); router.push("/checkout/success?order=SL2052"); };

  if (!lines.length) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="h-display text-xl">Your cart is empty</h1>
        <p className="mt-3 text-sm text-neutral-600">Add a frame to start, or load a sample cart to preview checkout.</p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/collections/personalised" className="btn-primary">Browse frames</Link>
          <button onClick={() => replaceAll(SAMPLE)} className="btn-outline">Load sample cart</button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 md:px-8 lg:grid-cols-[1fr_380px]">
      <div>
        {/* Stepper */}
        <ol className="mb-10 flex items-center gap-2 text-[11px] uppercase tracking-[0.18em]" aria-label="Checkout steps">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2 last:flex-none">
              <button onClick={() => i < step && goTo(i)} disabled={i > step} aria-current={i === step ? "step" : undefined} aria-label={`Step ${i + 1}: ${s}`}
                className={`flex min-h-10 items-center gap-2 ${i <= step ? "text-ink" : "text-neutral-500"}`}>
                <span className={`grid h-7 w-7 place-items-center rounded-full border text-[11px] ${i < step ? "border-ink bg-ink text-white" : i === step ? "border-ink" : "border-neutral-300"}`}>{i < step ? <Check size={13} /> : i + 1}</span>
                <span className="hidden sm:inline">{s}</span>
              </button>
              {i < STEPS.length - 1 && <span className={`h-px flex-1 ${i < step ? "bg-ink" : "bg-neutral-200"}`} />}
            </li>
          ))}
        </ol>

        {/* STEP 1 — PHOTOS */}
        {step === 0 && (
          <section>
            <h1 className="h-display text-xl">Your photos & personalisation</h1>
            <p className="mt-2 text-sm text-neutral-700">Upload the photos for each frame and check the text we&apos;ll print. Our designer will send you a proof before anything is printed.</p>
            {tried && missingTotal > 0 && (
              <p role="alert" data-error className="mt-5 flex items-center gap-2 border border-blush/40 bg-blush-soft px-4 py-3 text-sm text-blush-deep"><AlertCircle size={16} className="shrink-0" /> Please add {missingTotal} more photo{missingTotal > 1 ? "s" : ""} to continue. The items that still need photos are outlined below.</p>
            )}
            <div className="mt-6 space-y-6">
              {lines.map((l) => <LinePhotos key={l.key} l={l} onChange={(patch) => update(l.key, patch)} highlight={tried} />)}
            </div>

            <fieldset className="mt-8 border p-5">
              <legend className="px-2 text-xs uppercase tracking-[0.2em]">Send my design proof via</legend>
              <div className="flex flex-wrap gap-3">
                {(["whatsapp", "email"] as const).map((v) => (
                  <label key={v} className={`flex cursor-pointer items-center gap-2 border px-4 py-3 text-sm ${proofVia === v ? "border-ink" : "border-neutral-300"}`}>
                    <input type="radio" name="proof" checked={proofVia === v} onChange={() => setProofVia(v)} className="accent-ink" />{v === "whatsapp" ? "WhatsApp (fastest)" : "Email"}
                  </label>
                ))}
              </div>
            </fieldset>
          </section>
        )}

        {/* STEP 2 — DELIVERY */}
        {step === 1 && (
          <section className="space-y-8">
            <div>
              <h2 className="text-lg">Contact</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label="Email" type="email" autoComplete="email" value={form.email} onChange={set("email")} required error={tried ? errors.email : ""} />
                <Field label="Mobile number (WhatsApp)" type="tel" autoComplete="tel" inputMode="tel" value={form.phone} onChange={set("phone")} required error={tried ? errors.phone : ""} placeholder="07X XXX XXXX" />
              </div>
            </div>
            <div>
              <h2 className="text-lg">Delivery address</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2"><label htmlFor="country" className="mb-1 block text-xs text-neutral-700">Country/Region</label><input id="country" disabled value="Sri Lanka" className="w-full border border-neutral-300 bg-neutral-50 px-3 py-3 text-sm text-neutral-700" /></div>
                <Field label="First name" autoComplete="given-name" value={form.first} onChange={set("first")} required error={tried ? errors.first : ""} />
                <Field label="Last name" autoComplete="family-name" value={form.last} onChange={set("last")} />
                <div className="sm:col-span-2"><Field label="Address" autoComplete="address-line1" value={form.address} onChange={set("address")} required error={tried ? errors.address : ""} /></div>
                <div className="sm:col-span-2"><Field label="Apartment, suite, etc. (optional)" autoComplete="address-line2" value={form.apartment} onChange={set("apartment")} /></div>
                <Field label="City" autoComplete="address-level2" value={form.city} onChange={set("city")} required error={tried ? errors.city : ""} />
                <div className="grid grid-cols-2 gap-3">
                  <div><label htmlFor="district" className="mb-1 block text-xs text-neutral-700">District</label><select id="district" value={form.district} onChange={set("district")} className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm outline-none focus:border-ink">{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></div>
                  <Field label="Postal code" autoComplete="postal-code" inputMode="numeric" value={form.postal} onChange={set("postal")} />
                </div>
              </div>
            </div>
            <div>
              <h2 className="text-lg">When do you need it?</h2>
              <p className="mt-1 text-sm text-neutral-700">Tell us the occasion date and we&apos;ll plan design, printing and delivery around it.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div><label htmlFor="occasion" className="mb-1 block text-xs text-neutral-700">Occasion</label><select id="occasion" value={form.occasion} onChange={set("occasion")} className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm outline-none focus:border-ink">{OCCASIONS.map((o) => <option key={o}>{o}</option>)}</select></div>
                <Field label="Needed by (optional)" type="date" min={today} value={form.neededBy} onChange={set("neededBy")} error={tried ? errors.neededBy : ""} />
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
                      <label className={`flex cursor-pointer items-center gap-3 border px-4 py-3 ${on ? "border-ink" : "border-neutral-300"}`}>
                        <input type="checkbox" checked={on} onChange={() => setExtras(on ? extras.filter((x) => x !== a.id) : [...extras, a.id])} className="accent-ink" />
                        <span className="flex-1"><span className="block text-sm">{a.name}</span><span className="block text-xs text-neutral-600">{a.description}</span></span>
                        <span className="shrink-0 text-sm">+{formatLkr(a.priceCents)}</span>
                      </label>
                      {a.code === "giftwrap" && on && (
                        <textarea rows={2} maxLength={200} value={form.giftMessage} onChange={set("giftMessage")} aria-label="Message for the handwritten gift card" placeholder="Message for the handwritten card" className="mt-2 w-full border border-neutral-300 px-3 py-2.5 text-sm outline-none focus:border-ink" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* STEP 3 — PAYMENT */}
        {step === 2 && (
          <section className="space-y-8">
            <div className="divide-y border text-sm">
              <Review label="Contact" value={`${form.email} · ${form.phone}`} onEdit={() => goTo(1)} />
              <Review label="Ship to" value={[`${form.first} ${form.last}`.trim(), form.address, form.apartment, form.city, form.district, form.postal].filter((x) => x && x.trim()).join(", ")} onEdit={() => goTo(1)} />
              <Review label="Occasion" value={`${form.occasion}${form.neededBy ? ` · needed by ${fmtDate(form.neededBy)}` : ""}`} onEdit={() => goTo(1)} />
              <Review label="Photos" value={`${uploadedTotal} photo${uploadedTotal === 1 ? "" : "s"} uploaded · proof via ${proofVia === "whatsapp" ? "WhatsApp" : "email"}`} onEdit={() => goTo(0)} />
            </div>
            <div>
              <h2 className="text-lg">Payment</h2>
              <p className="mt-1 text-sm text-neutral-700">All transactions are secure and encrypted.</p>
              <div className="mt-4 divide-y border">
                <PayOption id="card" current={payment} set={setPayment} icon={CreditCard} title="Credit / Debit card" note="Visa, Mastercard, Amex via PayHere">
                  <p className="text-sm text-neutral-600">You&apos;ll be redirected to PayHere to complete your payment securely.</p>
                </PayOption>
                <PayOption id="cod" current={payment} set={setPayment} icon={Banknote} title="Cash on delivery" note="Pay the courier when your frame arrives">
                  <p className="text-sm text-neutral-600">For personalised orders we may call to confirm before starting the design.</p>
                </PayOption>
                <PayOption id="bank" current={payment} set={setPayment} icon={Building2} title="Bank transfer" note="Upload your payment slip">
                  <div className="text-sm">
                    <p className="text-neutral-600">Transfer <b>{formatLkr(total)}</b> to:</p>
                    <dl className="mt-2 grid grid-cols-[110px_1fr] gap-x-2 gap-y-1 text-neutral-800"><dt className="text-neutral-600">Bank</dt><dd>Commercial Bank, Nugegoda</dd><dt className="text-neutral-600">Account name</dt><dd>Secret Life (Pvt) Ltd</dd><dt className="text-neutral-600">Account no.</dt><dd>XXXX XXXX XXXX</dd><dt className="text-neutral-600">Reference</dt><dd>Your mobile number</dd></dl>
                    <div className="mt-4 w-28">
                      {/* TODO(prompt-08): the slip belongs to the order, which doesn't exist yet; it stays in the browser until then. */}
                      <UploaderProvider uploader={localOnlyUploader}><PhotoDropzone index={0} photo={slip} onChange={setSlip} compact label="Slip" target={SLIP_TARGET} /></UploaderProvider>
                    </div>
                    <p className="mt-1 text-xs text-neutral-600">Upload your payment slip (photo or screenshot). You can also send it on WhatsApp later.</p>
                  </div>
                </PayOption>
              </div>
            </div>
            <label className="flex items-start gap-3 text-sm text-neutral-700">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 accent-ink" />
              I understand my frame is printed only after I approve the digital proof, and personalised items can&apos;t be returned unless they arrive damaged.
            </label>
          </section>
        )}

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
          {step > 0 ? <button onClick={() => goTo(step - 1)} className="py-3 text-xs uppercase tracking-[0.2em] link-underline">← Back</button> : <Link href="/" className="py-3 text-xs uppercase tracking-[0.2em] link-underline">← Return to shop</Link>}
          {step < 2
            ? <button onClick={next} className="btn-primary">Continue to {STEPS[step + 1]?.toLowerCase()}</button>
            : (
              <div className="flex flex-col items-end gap-2">
                <button onClick={placeOrder} disabled={!agree} aria-describedby={agree ? undefined : "agree-hint"} className="btn-primary">{payment === "card" ? "Pay now" : "Place order"} · {formatLkr(total)}</button>
                {!agree && <p id="agree-hint" className="text-xs text-neutral-600">Tick the box above to place your order.</p>}
              </div>
            )}
        </div>
      </div>

      {/* SUMMARY */}
      <aside className="h-fit self-start border-neutral-200 bg-cream/60 p-6 lg:sticky lg:top-6 lg:border-l">
        <h2 className="text-xs uppercase tracking-[0.2em]">Order summary</h2>
        <ul className="mt-5 space-y-5">
          {lines.map((l, i) => {
            const missing = missingPhotos(l);
            return (
              <li key={l.key} className="flex gap-4">
                <div className="relative h-20 w-16 shrink-0 border bg-white">
                  <Image src={l.image} alt="" fill sizes="64px" className="object-cover" />
                  <span className="absolute -right-2 -top-2 grid h-5 w-5 place-items-center rounded-full bg-ink text-[10px] text-white">{l.qty}</span>
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate">{l.name}</p>
                  <p className="text-xs text-neutral-600">{l.sizeLabel} · {l.colourName}</p>
                  {l.photoSlots > 0 && (
                    <p className={`mt-1 flex items-center gap-1 text-xs ${missing ? "text-blush-deep" : "text-sage-deep"}`}>
                      {missing ? <><ImageIcon size={12} /> {l.photoSlots - missing}/{l.photoSlots} photos</> : <><CheckCircle2 size={12} /> Photos added</>}
                    </p>
                  )}
                </div>
                <span className="text-sm tabular-nums">{formatLkr(quote.totals.lines[i]?.lineTotalCents ?? 0)}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-6 flex gap-2">
          <input aria-label="Discount code or gift card" placeholder="Discount code or gift card" className="min-w-0 flex-1 border border-neutral-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-ink" />
          <button className="border border-neutral-300 bg-white px-4 text-sm hover:border-ink">Apply</button>
        </div>
        <dl className="mt-6 space-y-2 border-t pt-4 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{formatLkr(subtotal)}</dd></div>
          {chosen.map((a) => <div key={a.id} className="flex justify-between text-neutral-700"><dt>{a.name}</dt><dd className="tabular-nums">{formatLkr(a.priceCents)}</dd></div>)}
          <div className="flex justify-between"><dt>Shipping</dt><dd className="tabular-nums">{shipping ? formatLkr(shipping) : "Free"}</dd></div>
          <div className="flex items-baseline justify-between border-t pt-3 text-lg"><dt>Total</dt><dd className="tabular-nums"><span className="mr-1 text-xs text-neutral-600">LKR</span>{formatLkr(total)}</dd></div>
        </dl>
        {quote.error && <p role="alert" className="mt-4 flex items-start gap-2 text-xs text-blush-deep"><AlertCircle size={14} className="mt-px shrink-0" /> {quote.error}</p>}
        <p className="mt-5 text-xs leading-relaxed text-neutral-600">Free digital proof · 2 free revisions · printed only after your approval</p>
      </aside>
    </div>
  );
}

function LinePhotos({ l, onChange, highlight }: { l: CartLine; onChange: (p: Partial<CartLine>) => void; highlight: boolean }) {
  const missing = missingPhotos(l);
  const flagged = highlight && missing > 0;
  return (
    <article className={`border p-4 sm:p-5 ${flagged ? "border-2 border-blush-deep" : "border-neutral-200"}`} data-error={flagged || undefined} aria-labelledby={`line-${l.key}`}>
      <header className="flex gap-4">
        <div className="relative h-20 w-16 shrink-0 bg-cream"><Image src={l.image} alt="" fill sizes="64px" className="object-cover" /></div>
        <div className="min-w-0 flex-1">
          <h3 id={`line-${l.key}`} className="text-xs uppercase tracking-[0.18em]">{l.name}</h3>
          <p className="mt-1 text-xs text-neutral-600">{l.sizeLabel} · <span className="inline-block h-2.5 w-2.5 rounded-full border align-middle" style={{ background: l.colourHex }} /> {l.colourName} · Qty {l.qty}</p>
          {l.photoSlots > 0 && (
            <p className={`mt-2 text-xs ${missing ? "text-blush-deep" : "text-sage-deep"}`}>
              {missing ? `${l.photoSlots - missing} of ${l.photoSlots} photos added${flagged ? `. Add ${missing} more to continue.` : ""}` : "All photos added ✓"}
            </p>
          )}
        </div>
      </header>
      {l.kind === "wall_art" ? (
        <p className="mt-4 bg-cream px-4 py-3 text-sm text-neutral-700">Ready-made wall art: no photos needed.</p>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {l.photos.map((ph, i) => (
              <PhotoDropzone key={i} index={i} photo={ph} compact={l.photoSlots > 2} onChange={(p) => onChange({ photos: l.photos.map((x, j) => (j === i ? p : x)) })} />
            ))}
          </div>
          {l.textFields.length > 0 && (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {l.textFields.map((f) => (
                <label key={f} className="block">
                  <span className="mb-1 block text-xs text-neutral-700">{TEXT_FIELD_LABELS[f]}</span>
                  <input value={l.personalisation[f] ?? ""} maxLength={f === "message" ? 120 : 80} onChange={(e) => onChange({ personalisation: { ...l.personalisation, [f]: e.target.value } })} className="w-full border border-neutral-300 px-3 py-2.5 text-sm outline-none focus:border-ink" />
                </label>
              ))}
            </div>
          )}
          <label className="mt-3 block">
            <span className="mb-1 block text-xs text-neutral-700">Notes for our designer</span>
            <textarea rows={2} maxLength={500} value={l.instructions ?? ""} onChange={(e) => onChange({ instructions: e.target.value })} placeholder="Anything we should know? Colours, retouching, layout…" className="w-full border border-neutral-300 px-3 py-2.5 text-sm outline-none focus:border-ink" />
          </label>
        </>
      )}
    </article>
  );
}

function Field({ label, error, required, id, ...props }: { label: string; error?: string; required?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div data-error={error ? true : undefined}>
      <label htmlFor={inputId} className="mb-1 block text-xs text-neutral-700">{label}{required && <span className="text-blush-deep" aria-hidden> *</span>}</label>
      <input id={inputId} required={required} aria-invalid={error ? true : undefined} aria-describedby={error ? `${inputId}-error` : undefined} {...props}
        className={`w-full border bg-white px-3 py-3 text-sm outline-none focus:border-ink ${error ? "border-blush-deep" : "border-neutral-300"}`} />
      {error && <span id={`${inputId}-error`} className="mt-1 block text-xs text-blush-deep">{error}</span>}
    </div>
  );
}

function Review({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3">
      <span className="w-24 shrink-0 text-neutral-600">{label}</span>
      <span className="min-w-0 flex-1 break-words">{value || "—"}</span>
      <button onClick={onEdit} className="flex items-center gap-1 py-1 text-xs link-underline" aria-label={`Change ${label.toLowerCase()}`}><Pencil size={11} />Change</button>
    </div>
  );
}

function PayOption({ id, current, set, icon: Icon, title, note, children }: {
  id: "card" | "cod" | "bank"; current: string; set: (v: "card" | "cod" | "bank") => void; icon: React.ComponentType<{ size?: number }>; title: string; note: string; children: React.ReactNode;
}) {
  const on = current === id;
  return (
    <div className={on ? "bg-cream/50" : ""}>
      <label className="flex cursor-pointer items-center gap-3 px-4 py-4">
        <input type="radio" name="pay" checked={on} onChange={() => set(id)} className="h-4 w-4 accent-ink" />
        <Icon size={18} />
        <span className="flex-1"><span className="block text-sm">{title}</span><span className="block text-xs text-neutral-600">{note}</span></span>
      </label>
      {on && <div className="border-t bg-white px-4 py-4 sm:px-12">{children}</div>}
    </div>
  );
}
