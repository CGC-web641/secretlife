"use client";
import { useState } from "react";
import type { SettingsValues } from "@/shared/schemas/settings";
import { CheckField, localPhone, rupees, SectionCard, TextField, toCents, useSectionSave, type SaveSettingsSection } from "./parts";

type Props = { readonly values: SettingsValues; readonly save: SaveSettingsSection };

const SOCIAL = [["instagram", "Instagram"], ["facebook", "Facebook"], ["tiktok", "TikTok"], ["youtube", "YouTube"]] as const;

export function StoreSection({ values, save }: Props) {
  const { busy, errors, notice, submit } = useSectionSave("store", save);
  const [form, setForm] = useState({
    shop_name: values.shop_name, support_email: values.support_email, whatsapp_number: localPhone(values.whatsapp_number),
    google_review_url: values.google_review_url ?? "",
  });
  const [social, setSocial] = useState(Object.fromEntries(SOCIAL.map(([key]) => [key, values.social_links[key] ?? ""])));
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });
  return (
    <SectionCard id="store" title="Store" description="The shop's name and contact details, shown to customers, in emails and in search results." busy={busy} notice={notice}
      onSubmit={() => void submit({ ...form, social_links: social })}>
      <TextField label="Shop name" required maxLength={60} value={form.shop_name} onChange={set("shop_name")} error={errors["shop_name"]?.[0]} />
      <TextField label="Support email" type="email" required value={form.support_email} onChange={set("support_email")} hint="Customers' replies go here." error={errors["support_email"]?.[0]} />
      <TextField label="WhatsApp number" inputMode="tel" required value={form.whatsapp_number} onChange={set("whatsapp_number")} hint="The shop's WhatsApp business number, e.g. 077 123 4567." error={errors["whatsapp_number"]?.[0]} />
      <TextField label="Google review link" type="url" value={form.google_review_url} onChange={set("google_review_url")} hint="Leave empty to stop review requests." error={errors["google_review_url"]?.[0]} />
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Social links (https only; leave empty to hide)</legend>
        {SOCIAL.map(([key, label]) => (
          <TextField key={key} label={label} type="url" value={social[key] ?? ""} onChange={(e) => setSocial({ ...social, [key]: e.target.value })} />
        ))}
        <p className="text-xs text-red-700">{errors["social_links"]?.[0] ?? null}</p>
      </fieldset>
    </SectionCard>
  );
}

export function CheckoutSection({ values, save }: Props) {
  const { busy, errors, notice, submit } = useSectionSave("checkout", save);
  const [bankOn, setBankOn] = useState(values.bank_transfer_enabled);
  const [turnstile, setTurnstile] = useState(values.turnstile_enabled);
  const [bank, setBank] = useState(values.bank_transfer_details);
  const [form, setForm] = useState({
    delivery: rupees(values.delivery_fee_cents), threshold: rupees(values.free_delivery_threshold_cents),
    card: String(values.unpaid_expiry_hours_card), bankHours: String(values.unpaid_expiry_hours_bank),
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });
  const setBankField = (key: keyof typeof bank) => (e: React.ChangeEvent<HTMLInputElement>) => setBank({ ...bank, [key]: e.target.value });
  const onSubmit = () => void submit({
    bank_transfer_enabled: bankOn, turnstile_enabled: turnstile, bank_transfer_details: bank,
    delivery_fee_cents: toCents(form.delivery), free_delivery_threshold_cents: toCents(form.threshold),
    unpaid_expiry_hours_card: Number(form.card), unpaid_expiry_hours_bank: Number(form.bankHours),
  });
  return (
    <SectionCard id="checkout" title="Checkout" description="Payment methods, delivery charges and how long unpaid orders stay open. Card payments are always on (PayHere)." busy={busy} notice={notice} onSubmit={onSubmit}>
      <CheckField label="Bank transfer" hint="Offer bank transfer at checkout." checked={bankOn} onChange={setBankOn} />
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Bank details shown to customers</legend>
        <TextField label="Bank" value={bank.bank} onChange={setBankField("bank")} />
        <TextField label="Branch" value={bank.branch} onChange={setBankField("branch")} />
        <TextField label="Account name" value={bank.accountName} onChange={setBankField("accountName")} />
        <TextField label="Account number" inputMode="numeric" autoComplete="off" value={bank.accountNumber} onChange={setBankField("accountNumber")} hint="Shown in full only on this form." />
        <p className="text-xs text-red-700 sm:col-span-2">{errors["bank_transfer_details"]?.[0] ?? null}</p>
      </fieldset>
      <TextField label="Delivery fee (Rs)" inputMode="decimal" value={form.delivery} onChange={set("delivery")} error={errors["delivery_fee_cents"]?.[0]} />
      <TextField label="Free delivery from (Rs)" inputMode="decimal" value={form.threshold} onChange={set("threshold")} hint="Orders whose frames cost at least this ship free. Shown wherever free delivery is advertised." error={errors["free_delivery_threshold_cents"]?.[0]} />
      <TextField label="Unpaid card orders lapse after (hours)" type="number" min={1} max={72} value={form.card} onChange={set("card")} error={errors["unpaid_expiry_hours_card"]?.[0]} />
      <TextField label="Unpaid bank-transfer orders lapse after (hours)" type="number" min={12} max={168} value={form.bankHours} onChange={set("bankHours")} error={errors["unpaid_expiry_hours_bank"]?.[0]} />
      <CheckField label="Security check (Turnstile)" hint="Ask for a bot check at checkout. Needs the Turnstile keys in the environment." checked={turnstile} onChange={setTurnstile} />
    </SectionCard>
  );
}
