"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertCircle, Building2, Check, CheckCircle2, CreditCard, ImageIcon } from "lucide-react";
import { missingPhotos, useCart, type CartLine } from "@/features/cart";
import { PhotoDropzone } from "@/features/uploads";
import { TEXT_FIELD_LABELS, type AddOnDto, type DeliverySettingsDto } from "@/shared/catalog";
import { formatLkr } from "@/shared/format";
import { CURRENT_TERMS } from "@/shared/legal/terms-versions";
import type { CartProblem } from "@/shared/schemas/checkout";
import { loadDraft, saveDraft } from "./checkout-draft";
import { DeliveryStep } from "./DeliveryStep";
import { PayOption, Review, type PayMethod } from "./fields";
import {
  deliveryErrors,
  isBlocking,
  mapServerErrors,
  problemText,
  submitPayHereForm,
  toCreateInput,
  toValidateInput,
  type CreateOrder,
  type DeliveryField,
  type DeliveryForm,
  type ValidateCart,
} from "./checkout-input";
import { SAMPLE_CART } from "./sample-cart";
import { useCheckoutQuote, type GetQuote } from "./useCheckoutQuote";

const STEPS = ["Photos & details", "Delivery", "Payment"] as const;

/** Today's date in the shopper's own time zone, as YYYY-MM-DD (toISOString would give the UTC date). */
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** Format a YYYY-MM-DD date without shifting it by the viewer's time zone. */
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Live add-ons and delivery pricing from the store options service; the order service re-prices on submit. */
export interface CheckoutOptions {
  readonly addOns: readonly AddOnDto[];
  readonly delivery: DeliverySettingsDto;
}

/** The account's details, so the customer doesn't type them again. */
export interface CheckoutPrefill {
  readonly email: string;
  readonly contactName: string;
  readonly phone: string;
  readonly address: { readonly line1: string; readonly line2: string | null; readonly city: string; readonly district: string; readonly postalCode: string | null } | null;
}

export interface CheckoutFlowProps {
  readonly options: CheckoutOptions;
  readonly getQuote: GetQuote;
  readonly validateCart: ValidateCart;
  readonly createOrder: CreateOrder;
  readonly prefill: CheckoutPrefill;
  /** Shows "Load sample cart" on an empty cart (never in production). */
  readonly allowSample?: boolean;
  /** The methods the shop accepts right now, from the server (card is off while PayHere is disabled). */
  readonly paymentMethods: readonly PayMethod[];
}

const initialForm = (p: CheckoutPrefill): DeliveryForm => ({
  contactName: p.contactName, phone: p.phone, address: p.address?.line1 ?? "", apartment: p.address?.line2 ?? "", city: p.address?.city ?? "",
  district: p.address?.district ?? "Colombo", postalCode: p.address?.postalCode ?? "", occasion: "Birthday", neededBy: "", giftMessage: "", saveAddress: false,
});

/** A restored step, or the earlier one that still needs something (a photo that wasn't saved, a date now past). */
function reachableStep(step: number, lines: readonly CartLine[], form: DeliveryForm): number {
  if (lines.some((l) => missingPhotos(l) > 0)) return 0;
  return step === 2 && Object.keys(deliveryErrors(form, localToday())).length > 0 ? 1 : step;
}

export function CheckoutFlow(props: CheckoutFlowProps) {
  // The server can't know the saved cart: wait for it, so the page never claims the cart is empty.
  if (!useCart().ready) return <p role="status" className="px-4 py-24 text-center text-sm text-stone">Loading your cart…</p>;
  return <CheckoutSteps {...props} />;
}

function CheckoutSteps({ options, getQuote, validateCart, createOrder, prefill, allowSample = false, paymentMethods }: CheckoutFlowProps) {
  const { addOns, delivery } = options;
  const router = useRouter();
  const { lines, orderKey, update, remove, replaceAll, clear } = useCart();
  const [draft] = useState(() => loadDraft({ step: 0, form: initialForm(prefill), extras: [], payment: paymentMethods[0] ?? "bank", proofVia: "whatsapp" }, prefill.email, orderKey, paymentMethods));
  const [step, setStep] = useState(() => reachableStep(draft.step, lines, draft.form));
  const [tried, setTried] = useState(false);
  const [proofVia, setProofVia] = useState(draft.proofVia);
  const [form, setForm] = useState<DeliveryForm>(draft.form);
  const [serverFields, setServerFields] = useState<Partial<Record<DeliveryField, string>>>({});
  const [extras, setExtras] = useState<string[]>(draft.extras);
  const [payment, setPayment] = useState<PayMethod>(draft.payment);
  const canPay = paymentMethods.length > 0;
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lineProblems, setLineProblems] = useState<Record<string, readonly CartProblem[]>>({});
  const [submitErrors, setSubmitErrors] = useState<readonly string[]>([]);
  const hasLines = lines.length > 0;
  useEffect(() => {
    if (hasLines) saveDraft({ step, form, extras, payment, proofVia }, prefill.email, orderKey);
  }, [hasLines, step, form, extras, payment, proofVia, prefill.email, orderKey]);
  const setField = <K extends keyof DeliveryForm>(key: K, value: DeliveryForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setServerFields((e) => ({ ...e, [key]: undefined }));
  };

  const chosen = addOns.filter((a) => extras.includes(a.id));
  const quote = useCheckoutQuote(lines, chosen, delivery, getQuote);
  const { subtotalCents: subtotal, shippingCents: shipping, totalCents: total } = quote.totals;
  const missingTotal = lines.reduce((a, l) => a + missingPhotos(l), 0);
  const uploadedTotal = lines.reduce((a, l) => a + l.photos.filter(Boolean).length, 0);
  const today = localToday();
  const errors = { ...deliveryErrors(form, today), ...Object.fromEntries(Object.entries(serverFields).filter(([, v]) => v)) };
  const deliveryValid = Object.keys(errors).length === 0;

  const goTo = (s: number) => {
    setTried(false);
    setStep(s);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const showFirstProblem = () => requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-error]")?.scrollIntoView({ behavior: "smooth", block: "center" }));

  const checkCart = async (): Promise<boolean> => {
    const result = await validateCart(toValidateInput(lines));
    if (!result.ok) {
      setSubmitErrors([result.error.message]);
      return false;
    }
    const byKey: Record<string, readonly CartProblem[]> = {};
    for (const line of result.data.lines) {
      const key = lines[line.index]?.key;
      if (key && line.problems.length > 0) byKey[key] = line.problems;
    }
    setLineProblems(byKey);
    return result.data.lines.every((line) => !line.problems.some(isBlocking));
  };

  /** The customer accepted the number left: the warning goes, and "Continue" checks again. */
  const lowerQty = (key: string, qty: number) => {
    update(key, { qty });
    setLineProblems((all) => ({ ...all, [key]: (all[key] ?? []).filter((p) => p.type !== "not_enough_stock") }));
  };

  const next = async () => {
    setTried(true);
    setSubmitErrors([]);
    if ((step === 0 && missingTotal > 0) || (step === 1 && !deliveryValid)) return showFirstProblem();
    if (step === 0) {
      setBusy(true);
      const ok = await checkCart().finally(() => setBusy(false));
      if (!ok) return showFirstProblem();
    }
    goTo(step + 1);
  };

  const placeOrder = async () => {
    setBusy(true);
    setSubmitErrors([]);
    const input = toCreateInput(lines, { idempotencyKey: orderKey, form, addOnCodes: chosen.map((a) => a.code), proofChannel: proofVia, paymentMethod: payment, termsVersion: CURRENT_TERMS.version });
    const result = await createOrder(input).catch(() => null);
    if (!result || !result.ok) {
      setBusy(false);
      const mapped = mapServerErrors(result?.ok === false ? result.error.fieldErrors : undefined, result?.ok === false ? result.error.message : "We couldn't reach the shop. Please check your connection and try again.");
      setServerFields(mapped.fields);
      setSubmitErrors(mapped.messages);
      if (mapped.step < 2) goTo(mapped.step);
      return;
    }
    clear();
    const { next: nextStep } = result.data;
    if (nextStep.type === "payhere") submitPayHereForm(nextStep.url, nextStep.fields);
    else router.push(nextStep.url);
  };

  if (!lines.length) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="h-display text-3xl">Your cart is empty</h1>
        <p className="mt-3 text-sm text-stone">Add a frame to start{allowSample ? ", or load a sample cart to preview checkout" : ""}.</p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/collections/personalised" className="btn-primary">Browse frames</Link>
          {allowSample && <button type="button" onClick={() => replaceAll(SAMPLE_CART)} className="btn-outline">Load sample cart</button>}
        </div>
      </div>
    );
  }

  return (
    // minmax(0, …) tracks and min-w-0 children: a long product name in the summary (truncated, so
    // its min-content is the whole name) would otherwise widen the column past a phone's screen.
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 py-10 md:px-8 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        <ol className="mb-10 flex items-center gap-2 text-[11px] uppercase tracking-[0.18em]" aria-label="Checkout steps">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2 last:flex-none">
              <button type="button" onClick={() => i < step && goTo(i)} disabled={i > step} aria-current={i === step ? "step" : undefined} aria-label={`Step ${i + 1}: ${s}`}
                className={`flex min-h-10 items-center gap-2 ${i <= step ? "text-ink" : "text-stone"}`}>
                <span className={`grid h-7 w-7 place-items-center rounded-full border text-[11px] ${i < step ? "border-ink bg-ink text-white" : i === step ? "border-ink" : "border-stone/40"}`}>{i < step ? <Check size={13} /> : i + 1}</span>
                <span className="hidden sm:inline">{s}</span>
              </button>
              {i < STEPS.length - 1 && <span className={`h-px flex-1 ${i < step ? "bg-ink" : "bg-line"}`} />}
            </li>
          ))}
        </ol>

        {submitErrors.length > 0 && (
          <div role="alert" data-error className="mb-6 border border-burgundy/40 bg-burgundy/5 px-4 py-3 text-sm text-burgundy">
            <p className="flex items-center gap-2"><AlertCircle size={16} className="shrink-0" /> We couldn&apos;t place your order yet:</p>
            <ul className="mt-2 list-disc pl-8">{submitErrors.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        )}

        {step === 0 && (
          <section>
            <h1 className="h-display text-3xl">Your photos & personalisation</h1>
            <p className="mt-2 text-sm text-stone">Upload the photos for each frame and check the text we&apos;ll print. Our designer will send you a proof before anything is printed.</p>
            {tried && missingTotal > 0 && (
              <p role="alert" data-error className="mt-5 flex items-center gap-2 border border-burgundy/40 bg-burgundy/5 px-4 py-3 text-sm text-burgundy"><AlertCircle size={16} className="shrink-0" /> Please add {missingTotal} more photo{missingTotal > 1 ? "s" : ""} to continue. The items that still need photos are outlined below.</p>
            )}
            <div className="mt-6 space-y-6">
              {lines.map((l) => <LinePhotos key={l.key} l={l} onChange={(patch) => update(l.key, patch)} onRemove={() => remove(l.key)} onLowerQty={(qty) => lowerQty(l.key, qty)} highlight={tried} problems={lineProblems[l.key] ?? []} />)}
            </div>
            <fieldset className="mt-8 border p-5">
              <legend className="px-2 text-xs uppercase tracking-[0.2em]">Send my design proof via</legend>
              <div className="flex flex-wrap gap-3">
                {(["whatsapp", "email"] as const).map((v) => (
                  <label key={v} className={`flex cursor-pointer items-center gap-2 border px-4 py-3 text-sm ${proofVia === v ? "border-ink" : "border-stone/40"}`}>
                    <input type="radio" name="proof" checked={proofVia === v} onChange={() => setProofVia(v)} className="accent-ink" />{v === "whatsapp" ? "WhatsApp (fastest)" : "Email"}
                  </label>
                ))}
              </div>
            </fieldset>
          </section>
        )}

        {step === 1 && (
          <DeliveryStep email={prefill.email} proofVia={proofVia} form={form} errors={tried ? errors : serverFields} setField={setField} today={today} addOns={addOns} extras={extras}
            toggleExtra={(id) => setExtras((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]))} />
        )}

        {step === 2 && (
          <section className="space-y-8">
            <div className="divide-y border text-sm">
              <Review label="Contact" value={`${form.contactName} · ${form.phone} · ${prefill.email}`} onEdit={() => goTo(1)} />
              <Review label="Ship to" value={[form.address, form.apartment, form.city, form.district, form.postalCode].filter((x) => x && x.trim()).join(", ")} onEdit={() => goTo(1)} />
              <Review label="Occasion" value={`${form.occasion}${form.neededBy ? ` · needed by ${fmtDate(form.neededBy)}` : ""}`} onEdit={() => goTo(1)} />
              <Review label="Photos" value={`${uploadedTotal} photo${uploadedTotal === 1 ? "" : "s"} uploaded · proof via ${proofVia === "whatsapp" ? "WhatsApp" : "email"}`} onEdit={() => goTo(0)} />
            </div>
            <div>
              <h2 className="text-lg">Payment</h2>
              <p className="mt-1 text-sm text-stone">All transactions are secure and encrypted.</p>
              <div className="mt-4 divide-y border">
                {paymentMethods.includes("card") && (
                  <PayOption id="card" current={payment} set={setPayment} icon={CreditCard} title="Credit / Debit card" note="Visa, Mastercard, Amex via PayHere">
                    <p className="text-sm text-stone">You&apos;ll be redirected to PayHere to complete your payment securely. We never see your card details.</p>
                  </PayOption>
                )}
                {paymentMethods.includes("bank") && (
                  <PayOption id="bank" current={payment} set={setPayment} icon={Building2} title="Bank transfer" note="Transfer, then upload your payment slip">
                    <p className="text-sm text-stone">After you place the order we&apos;ll show our bank details. Transfer <b>{formatLkr(total)}</b> within 72 hours and upload the slip on your order page.</p>
                  </PayOption>
                )}
                {!canPay && <p role="alert" className="p-4 text-sm text-stone">We can&apos;t take payments online right now. Please message us on WhatsApp to place your order.</p>}
              </div>
            </div>
            <p className="text-sm text-stone">Your frame is printed only after you approve the digital proof. Personalised items can&apos;t be returned for a change of mind; anything that arrives damaged or defective will be put right.</p>
            <label className="flex items-start gap-3 text-sm text-stone">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 accent-ink" />
              {CURRENT_TERMS.text}
            </label>
          </section>
        )}

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
          {step > 0 ? <button type="button" onClick={() => goTo(step - 1)} className="py-3 text-xs uppercase tracking-[0.2em] link-underline">← Back</button> : <Link href="/" className="py-3 text-xs uppercase tracking-[0.2em] link-underline">← Return to shop</Link>}
          {step < 2
            ? <button type="button" onClick={() => void next()} disabled={busy} className="btn-primary">Continue to {STEPS[step + 1]?.toLowerCase()}</button>
            : (
              <div className="flex flex-col items-end gap-2">
                <button type="button" onClick={() => void placeOrder()} disabled={!agree || busy || !canPay} aria-describedby={agree ? undefined : "agree-hint"} className="btn-primary">{busy ? "Placing your order…" : `${payment === "card" ? "Pay now" : "Place order"} · ${formatLkr(total)}`}</button>
                {!agree && <p id="agree-hint" className="text-xs text-stone">Tick the box above to place your order.</p>}
              </div>
            )}
        </div>
      </div>

      <aside className="h-fit min-w-0 self-start border-line bg-paper p-6 lg:sticky lg:top-6 lg:border-l">
        <h2 className="text-xs uppercase tracking-[0.2em]">Order summary</h2>
        <ul className="mt-5 space-y-5">
          {lines.map((l, i) => {
            const missing = missingPhotos(l);
            return (
              <li key={l.key} className="flex gap-4">
                <div className="relative h-20 w-16 shrink-0 border bg-paper">
                  <Image src={l.image} alt="" fill sizes="64px" className="object-cover" />
                  <span className="absolute -right-2 -top-2 grid h-5 w-5 place-items-center rounded-full bg-ink text-[10px] text-white">{l.qty}</span>
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate">{l.name}</p>
                  <p className="text-xs text-stone">{l.sizeLabel} · {l.colourName}{l.frameTypeName ? ` · ${l.frameTypeName}` : ""}</p>
                  {l.photoSlots > 0 && (
                    <p className={`mt-1 flex items-center gap-1 text-xs ${missing ? "text-burgundy" : "text-sage-deep"}`}>
                      {missing ? <><ImageIcon size={12} /> {l.photoSlots - missing}/{l.photoSlots} photos</> : <><CheckCircle2 size={12} /> Photos added</>}
                    </p>
                  )}
                </div>
                <span className="text-sm tabular-nums">{formatLkr(quote.totals.lines[i]?.lineTotalCents ?? 0)}</span>
              </li>
            );
          })}
        </ul>
        <dl className="mt-6 space-y-2 border-t pt-4 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{formatLkr(subtotal)}</dd></div>
          {chosen.map((a) => <div key={a.id} className="flex justify-between text-stone"><dt>{a.name}</dt><dd className="tabular-nums">{formatLkr(a.priceCents)}</dd></div>)}
          <div className="flex justify-between"><dt>Shipping</dt><dd className="tabular-nums">{shipping ? formatLkr(shipping) : "Free"}</dd></div>
          <div className="flex items-baseline justify-between border-t pt-3 text-lg"><dt>Total</dt><dd className="tabular-nums"><span className="mr-1 text-xs text-stone">LKR</span>{formatLkr(total)}</dd></div>
        </dl>
        {quote.error && <p role="alert" className="mt-4 flex items-start gap-2 text-xs text-burgundy"><AlertCircle size={14} className="mt-px shrink-0" /> {quote.error}</p>}
        <p className="mt-5 text-xs leading-relaxed text-stone">Free digital proof · 2 free revisions · printed only after your approval</p>
      </aside>
    </div>
  );
}

interface LinePhotosProps {
  readonly l: CartLine;
  readonly onChange: (p: Partial<CartLine>) => void;
  readonly onRemove: () => void;
  readonly onLowerQty: (qty: number) => void;
  readonly highlight: boolean;
  readonly problems: readonly CartProblem[];
}

function LinePhotos({ l, onChange, onRemove, onLowerQty, highlight, problems }: LinePhotosProps) {
  const left = problems.reduce((n, p) => (p.type === "not_enough_stock" ? p.available : n), 0);
  const missing = missingPhotos(l);
  const flagged = (highlight && missing > 0) || problems.length > 0;
  return (
    <article className={`border p-4 sm:p-5 ${flagged ? "border-2 border-burgundy" : "border-line"}`} data-error={flagged || undefined} aria-labelledby={`line-${l.key}`}>
      <header className="flex gap-4">
        <div className="relative h-20 w-16 shrink-0 bg-paper"><Image src={l.image} alt="" fill sizes="64px" className="object-cover" /></div>
        <div className="min-w-0 flex-1">
          <h3 id={`line-${l.key}`} className="text-xs uppercase tracking-[0.18em]">{l.name}</h3>
          <p className="mt-1 text-xs text-stone">{l.sizeLabel} · <span className="inline-block h-2.5 w-2.5 rounded-full border align-middle" style={{ background: l.colourHex }} /> {l.colourName}{l.frameTypeName ? ` · ${l.frameTypeName}` : ""} · Qty {l.qty}</p>
          {l.photoSlots > 0 && (
            <p className={`mt-2 text-xs ${missing ? "text-burgundy" : "text-sage-deep"}`}>
              {missing ? `${l.photoSlots - missing} of ${l.photoSlots} photos added${highlight && missing ? `. Add ${missing} more to continue.` : ""}` : "All photos added ✓"}
            </p>
          )}
          {problems.length > 0 && <ul role="alert" className="mt-2 space-y-1 text-xs text-burgundy">{problems.map(problemText).map((text) => <li key={text}>{text}</li>)}</ul>}
          {left > 0 && <button type="button" onClick={() => onLowerQty(left)} className="mr-4 mt-1 py-2 text-xs link-underline" aria-label={`Change ${l.name} to ${left}`}>Change to {left}</button>}
          {problems.length > 0 && <button type="button" onClick={onRemove} className="mt-1 py-2 text-xs link-underline" aria-label={`Remove ${l.name}`}>Remove</button>}
        </div>
      </header>
      {l.kind === "wall_art" ? (
        <p className="mt-4 bg-paper px-4 py-3 text-sm text-stone">Ready-made wall art: no photos needed.</p>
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
                  <span className="mb-1 block text-xs text-stone">{TEXT_FIELD_LABELS[f]}</span>
                  <input value={l.personalisation[f] ?? ""} maxLength={f === "message" ? 120 : 80} onChange={(e) => onChange({ personalisation: { ...l.personalisation, [f]: e.target.value } })} className="w-full border border-stone/40 px-3 py-2.5 text-sm outline-none focus:border-ink" />
                </label>
              ))}
            </div>
          )}
          <label className="mt-3 block">
            <span className="mb-1 block text-xs text-stone">Notes for our designer</span>
            <textarea rows={2} maxLength={500} value={l.instructions ?? ""} onChange={(e) => onChange({ instructions: e.target.value })} placeholder="Anything we should know? Colours, retouching, layout…" className="w-full border border-stone/40 px-3 py-2.5 text-sm outline-none focus:border-ink" />
          </label>
        </>
      )}
    </article>
  );
}
