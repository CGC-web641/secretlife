"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, Banknote, Building2, Check, CheckCircle2, CreditCard, ImageIcon, Pencil } from "lucide-react";
import { missingPhotos, useCart, type CartLine, type UploadedPhoto } from "@/components/store/CartProvider";
import { PhotoDropzone } from "@/components/store/PhotoDropzone";
import { addOns, daysUntil, DELIVERY_FEE, formatRs, FREE_DELIVERY, TEXT_FIELD_LABELS } from "@/lib/data";

const STEPS = ["Photos & details", "Delivery", "Payment"] as const;
const DISTRICTS = ["Colombo", "Gampaha", "Kalutara", "Kandy", "Matale", "Nuwara Eliya", "Galle", "Matara", "Hambantota", "Jaffna", "Kurunegala", "Puttalam", "Anuradhapura", "Polonnaruwa", "Badulla", "Monaragala", "Ratnapura", "Kegalle", "Trincomalee", "Batticaloa", "Ampara", "Mannar", "Vavuniya", "Mullaitivu", "Kilinochchi"];
const OCCASIONS = ["Birthday", "Anniversary", "Graduation", "Wedding", "New baby", "Just because", "Other"];

const SAMPLE: CartLine[] = [
  { key: "demo-1", slug: "four-photo-collage-frame", name: "Four-Photo Collage Frame", image: "/placeholders/f-collage-oak.svg", kind: "personalised", sizeLabel: "Large · 16 × 20 in", colourName: "Natural Oak", colourHex: "#c49a6c",
    unitPrice: 7047, qty: 1, photoSlots: 4, textFields: ["title"], photos: [null, null, null, null], personalisation: { title: "Amma's 60th" } },
  { key: "demo-2", slug: "anniversary-names-frame", name: "Anniversary Names & Date Print", image: "/placeholders/f-names-black.svg", kind: "personalised", sizeLabel: "A4 · 8.3 × 11.7 in", colourName: "Matte Black", colourHex: "#1d1d1d",
    unitPrice: 2792, qty: 1, photoSlots: 1, textFields: ["names", "date", "message"], photos: [null], personalisation: {} },
  { key: "demo-3", slug: "sage-botanical-print", name: "Sage Botanical Wall Art", image: "/placeholders/a-botanical-oak.svg", kind: "wall-art", sizeLabel: "A4 · 8.3 × 11.7 in", colourName: "Natural Oak", colourHex: "#c49a6c",
    unitPrice: 3790, qty: 1, photoSlots: 0, textFields: [], photos: [], personalisation: {} },
];

export default function CheckoutPage() {
  const router = useRouter();
  const { lines, update, subtotal, replaceAll, clear } = useCart();
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const [proofVia, setProofVia] = useState<"whatsapp" | "email">("whatsapp");
  const [form, setForm] = useState({ email: "", phone: "", first: "", last: "", address: "", apartment: "", city: "", district: "Colombo", postal: "", occasion: "Birthday", neededBy: "", giftMessage: "" });
  const [extras, setExtras] = useState<string[]>([]);
  const [payment, setPayment] = useState<"card" | "cod" | "bank">("card");
  const [agree, setAgree] = useState(false);
  const [slip, setSlip] = useState<UploadedPhoto | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const extrasTotal = extras.reduce((a, id) => a + (addOns.find((x) => x.id === id)?.price ?? 0), 0);
  const shipping = subtotal >= FREE_DELIVERY ? 0 : DELIVERY_FEE;
  const total = subtotal + extrasTotal + shipping;
  const missingTotal = lines.reduce((a, l) => a + missingPhotos(l), 0);
  const days = form.neededBy ? daysUntil(form.neededBy, new Date().toISOString().slice(0, 10)) : undefined;
  const deliveryValid = form.email && form.phone && form.first && form.address && form.city;

  const next = () => {
    setTried(true);
    if (step === 0 && missingTotal > 0) return;
    if (step === 1 && !deliveryValid) return;
    setTried(false);
    setStep(step + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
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
        <ol className="mb-10 flex items-center gap-2 text-[11px] uppercase tracking-[0.18em]">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2">
              <button onClick={() => i < step && setStep(i)} disabled={i > step} className={`flex items-center gap-2 ${i <= step ? "text-ink" : "text-neutral-400"}`}>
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
            <p className="mt-2 text-sm text-neutral-600">Upload the photos for each frame and check the text we&apos;ll print. Our designer will send you a proof before anything is printed.</p>
            {tried && missingTotal > 0 && (
              <p role="alert" className="mt-5 flex items-center gap-2 border border-blush/40 bg-blush-soft px-4 py-3 text-sm text-blush-deep"><AlertCircle size={16} /> Please add {missingTotal} more photo{missingTotal > 1 ? "s" : ""} to continue.</p>
            )}
            <div className="mt-6 space-y-6">
              {lines.map((l) => <LinePhotos key={l.key} l={l} onChange={(patch) => update(l.key, patch)} highlight={tried} />)}
            </div>

            <fieldset className="mt-8 border p-5">
              <legend className="px-2 text-xs uppercase tracking-[0.2em]">Send my design proof via</legend>
              <div className="flex flex-wrap gap-3">
                {(["whatsapp", "email"] as const).map((v) => (
                  <label key={v} className={`flex cursor-pointer items-center gap-2 border px-4 py-3 text-sm ${proofVia === v ? "border-ink" : "border-neutral-200"}`}>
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
                <Field label="Email" type="email" value={form.email} onChange={set("email")} required tried={tried} />
                <Field label="Mobile number (WhatsApp)" type="tel" value={form.phone} onChange={set("phone")} required tried={tried} placeholder="07X XXX XXXX" />
              </div>
            </div>
            <div>
              <h2 className="text-lg">Delivery address</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2"><label className="mb-1 block text-xs text-neutral-600">Country/Region</label><input disabled value="Sri Lanka" className="w-full border border-neutral-300 bg-neutral-50 px-3 py-3 text-sm" /></div>
                <Field label="First name" value={form.first} onChange={set("first")} required tried={tried} />
                <Field label="Last name" value={form.last} onChange={set("last")} />
                <div className="sm:col-span-2"><Field label="Address" value={form.address} onChange={set("address")} required tried={tried} /></div>
                <div className="sm:col-span-2"><Field label="Apartment, suite, etc. (optional)" value={form.apartment} onChange={set("apartment")} /></div>
                <Field label="City" value={form.city} onChange={set("city")} required tried={tried} />
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="mb-1 block text-xs text-neutral-600">District</label><select value={form.district} onChange={set("district")} className="w-full border border-neutral-300 px-3 py-3 text-sm outline-none focus:border-ink">{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></div>
                  <Field label="Postal code" value={form.postal} onChange={set("postal")} />
                </div>
              </div>
            </div>
            <div>
              <h2 className="text-lg">When do you need it?</h2>
              <p className="mt-1 text-sm text-neutral-600">Tell us the occasion date and we&apos;ll plan design, printing and delivery around it.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div><label className="mb-1 block text-xs text-neutral-600">Occasion</label><select value={form.occasion} onChange={set("occasion")} className="w-full border border-neutral-300 px-3 py-3 text-sm outline-none focus:border-ink">{OCCASIONS.map((o) => <option key={o}>{o}</option>)}</select></div>
                <Field label="Needed by (optional)" type="date" value={form.neededBy} onChange={set("neededBy")} />
              </div>
              {days !== undefined && days < 6 && (
                <p className="mt-3 flex items-start gap-2 bg-amber-50 p-3 text-sm text-amber-800"><AlertCircle size={16} className="mt-0.5 shrink-0" />That&apos;s only {Math.max(days, 0)} day{days === 1 ? "" : "s"} away. Add <b className="mx-1">Express design</b> below so we can make it in time.</p>
              )}
            </div>
            <div>
              <h2 className="text-lg">Extras</h2>
              <div className="mt-4 space-y-3">
                {addOns.filter((a) => a.active).map((a) => {
                  const on = extras.includes(a.id);
                  return (
                    <div key={a.id}>
                      <label className={`flex cursor-pointer items-center gap-3 border px-4 py-3 ${on ? "border-ink" : "border-neutral-200"}`}>
                        <input type="checkbox" checked={on} onChange={() => setExtras(on ? extras.filter((x) => x !== a.id) : [...extras, a.id])} className="accent-ink" />
                        <span className="flex-1"><span className="block text-sm">{a.name}</span><span className="block text-xs text-neutral-500">{a.description}</span></span>
                        <span className="text-sm">+{formatRs(a.price)}</span>
                      </label>
                      {a.id === "giftwrap" && on && (
                        <textarea rows={2} value={form.giftMessage} onChange={set("giftMessage")} placeholder="Message for the handwritten card" className="mt-2 w-full border border-neutral-300 px-3 py-2.5 text-sm outline-none focus:border-ink" />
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
              <Review label="Contact" value={`${form.email} · ${form.phone}`} onEdit={() => setStep(1)} />
              <Review label="Ship to" value={[`${form.first} ${form.last}`.trim(), form.address, form.apartment, form.city, form.district, form.postal].filter((x) => x && x.trim()).join(", ")} onEdit={() => setStep(1)} />
              <Review label="Occasion" value={`${form.occasion}${form.neededBy ? ` · needed by ${new Date(form.neededBy).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}` : ""}`} onEdit={() => setStep(1)} />
              <Review label="Photos" value={`${lines.reduce((a, l) => a + l.photos.length, 0)} photos uploaded · proof via ${proofVia === "whatsapp" ? "WhatsApp" : "email"}`} onEdit={() => setStep(0)} />
            </div>
            <div>
              <h2 className="text-lg">Payment</h2>
              <p className="mt-1 text-sm text-neutral-600">All transactions are secure and encrypted.</p>
              <div className="mt-4 divide-y border">
                <PayOption id="card" current={payment} set={setPayment} icon={CreditCard} title="Credit / Debit card" note="Visa, Mastercard, Amex via PayHere">
                  <p className="text-sm text-neutral-600">You&apos;ll be redirected to PayHere to complete your payment securely.</p>
                </PayOption>
                <PayOption id="cod" current={payment} set={setPayment} icon={Banknote} title="Cash on delivery" note="Pay the courier when your frame arrives">
                  <p className="text-sm text-neutral-600">For personalised orders we may call to confirm before starting the design.</p>
                </PayOption>
                <PayOption id="bank" current={payment} set={setPayment} icon={Building2} title="Bank transfer" note="Upload your payment slip">
                  <div className="text-sm">
                    <p className="text-neutral-600">Transfer <b>{formatRs(total)}</b> to:</p>
                    <dl className="mt-2 grid grid-cols-[120px_1fr] gap-y-1 text-neutral-700"><dt className="text-neutral-500">Bank</dt><dd>Commercial Bank — Nugegoda</dd><dt className="text-neutral-500">Account name</dt><dd>Secret Life (Pvt) Ltd</dd><dt className="text-neutral-500">Account no.</dt><dd>XXXX XXXX XXXX</dd><dt className="text-neutral-500">Reference</dt><dd>Your mobile number</dd></dl>
                    <div className="mt-4 w-28"><PhotoDropzone index={0} photo={slip} onChange={setSlip} compact label="Slip" /></div>
                    <p className="mt-1 text-xs text-neutral-500">Upload your payment slip (photo or screenshot). You can also send it on WhatsApp later.</p>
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

        <div className="mt-10 flex items-center justify-between border-t pt-6">
          {step > 0 ? <button onClick={() => setStep(step - 1)} className="text-xs uppercase tracking-[0.2em] link-underline">← Back</button> : <Link href="/" className="text-xs uppercase tracking-[0.2em] link-underline">← Return to shop</Link>}
          {step < 2
            ? <button onClick={next} className="btn-primary">Continue to {STEPS[step + 1].toLowerCase()}</button>
            : <button onClick={placeOrder} disabled={!agree} className="btn-primary">{payment === "card" ? "Pay now" : "Place order"} · {formatRs(total)}</button>}
        </div>
      </div>

      {/* SUMMARY */}
      <aside className="h-fit self-start border-neutral-200 bg-cream/60 p-6 lg:sticky lg:top-6 lg:border-l">
        <h2 className="text-xs uppercase tracking-[0.2em]">Order summary</h2>
        <ul className="mt-5 space-y-5">
          {lines.map((l) => {
            const missing = missingPhotos(l);
            return (
              <li key={l.key} className="flex gap-4">
                <div className="relative h-20 w-16 shrink-0 border bg-white">
                  <Image src={l.image} alt="" fill sizes="64px" className="object-cover" />
                  <span className="absolute -right-2 -top-2 grid h-5 w-5 place-items-center rounded-full bg-ink text-[10px] text-white">{l.qty}</span>
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate">{l.name}</p>
                  <p className="text-xs text-neutral-500">{l.sizeLabel} · {l.colourName}</p>
                  {l.photoSlots > 0 && (
                    <p className={`mt-1 flex items-center gap-1 text-xs ${missing ? "text-blush-deep" : "text-sage-deep"}`}>
                      {missing ? <><ImageIcon size={12} /> {l.photoSlots - missing}/{l.photoSlots} photos</> : <><CheckCircle2 size={12} /> Photos added</>}
                    </p>
                  )}
                </div>
                <span className="text-sm tabular-nums">{formatRs(l.unitPrice * l.qty)}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-6 flex gap-2">
          <input placeholder="Discount code or gift card" className="flex-1 border border-neutral-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-ink" />
          <button className="border border-neutral-300 bg-white px-4 text-sm hover:border-ink">Apply</button>
        </div>
        <dl className="mt-6 space-y-2 border-t pt-4 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{formatRs(subtotal)}</dd></div>
          {extras.map((id) => { const a = addOns.find((x) => x.id === id)!; return <div key={id} className="flex justify-between text-neutral-600"><dt>{a.name}</dt><dd className="tabular-nums">{formatRs(a.price)}</dd></div>; })}
          <div className="flex justify-between"><dt>Shipping</dt><dd className="tabular-nums">{shipping ? formatRs(shipping) : "Free"}</dd></div>
          <div className="flex items-baseline justify-between border-t pt-3 text-lg"><dt>Total</dt><dd className="tabular-nums"><span className="mr-1 text-xs text-neutral-500">LKR</span>{formatRs(total)}</dd></div>
        </dl>
        <p className="mt-5 text-xs leading-relaxed text-neutral-500">Free digital proof · 2 free revisions · printed only after your approval</p>
      </aside>
    </div>
  );
}

function LinePhotos({ l, onChange, highlight }: { l: CartLine; onChange: (p: Partial<CartLine>) => void; highlight: boolean }) {
  const missing = missingPhotos(l);
  return (
    <article className={`border p-5 ${highlight && missing ? "border-blush" : "border-neutral-200"}`}>
      <header className="flex gap-4">
        <div className="relative h-20 w-16 shrink-0 bg-cream"><Image src={l.image} alt="" fill sizes="64px" className="object-cover" /></div>
        <div className="flex-1">
          <h3 className="text-xs uppercase tracking-[0.18em]">{l.name}</h3>
          <p className="mt-1 text-xs text-neutral-500">{l.sizeLabel} · <span className="inline-block h-2.5 w-2.5 rounded-full border align-middle" style={{ background: l.colourHex }} /> {l.colourName} · Qty {l.qty}</p>
          {l.photoSlots > 0 && <p className={`mt-2 text-xs ${missing ? "text-blush-deep" : "text-sage-deep"}`}>{missing ? `${l.photoSlots - missing} of ${l.photoSlots} photos added` : "All photos added ✓"}</p>}
        </div>
      </header>
      {l.kind === "wall-art" ? (
        <p className="mt-4 bg-cream px-4 py-3 text-sm text-neutral-600">Ready-made wall art — no photos needed.</p>
      ) : (
        <>
          <div className={`mt-5 grid gap-3 ${l.photoSlots > 2 ? "grid-cols-4" : "grid-cols-3 sm:grid-cols-4"}`}>
            {l.photos.map((ph, i) => (
              <PhotoDropzone key={i} index={i} photo={ph} compact={l.photoSlots > 2} onChange={(p) => onChange({ photos: l.photos.map((x, j) => (j === i ? p : x)) })} />
            ))}
          </div>
          {l.textFields.length > 0 && (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {l.textFields.map((f) => (
                <label key={f} className="block">
                  <span className="mb-1 block text-xs text-neutral-600">{TEXT_FIELD_LABELS[f]}</span>
                  <input value={l.personalisation[f] ?? ""} onChange={(e) => onChange({ personalisation: { ...l.personalisation, [f]: e.target.value } })} className="w-full border border-neutral-300 px-3 py-2.5 text-sm outline-none focus:border-ink" />
                </label>
              ))}
            </div>
          )}
          <label className="mt-3 block">
            <span className="mb-1 block text-xs text-neutral-600">Notes for our designer</span>
            <textarea rows={2} value={l.instructions ?? ""} onChange={(e) => onChange({ instructions: e.target.value })} placeholder="Anything we should know? Colours, retouching, layout…" className="w-full border border-neutral-300 px-3 py-2.5 text-sm outline-none focus:border-ink" />
          </label>
        </>
      )}
    </article>
  );
}

function Field({ label, tried, required, ...props }: { label: string; tried?: boolean; required?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  const error = tried && required && !props.value;
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-neutral-600">{label}{required && <span className="text-blush"> *</span>}</span>
      <input {...props} className={`w-full border px-3 py-3 text-sm outline-none focus:border-ink ${error ? "border-blush" : "border-neutral-300"}`} />
      {error && <span className="mt-1 block text-xs text-blush-deep">Required</span>}
    </label>
  );
}

function Review({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return (
    <div className="flex items-start gap-4 px-4 py-3">
      <span className="w-24 shrink-0 text-neutral-500">{label}</span>
      <span className="flex-1">{value || "—"}</span>
      <button onClick={onEdit} className="flex items-center gap-1 text-xs link-underline"><Pencil size={11} />Change</button>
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
        <input type="radio" name="pay" checked={on} onChange={() => set(id)} className="accent-ink" />
        <Icon size={18} />
        <span className="flex-1"><span className="block text-sm">{title}</span><span className="block text-xs text-neutral-500">{note}</span></span>
      </label>
      {on && <div className="border-t bg-white px-12 py-4">{children}</div>}
    </div>
  );
}
