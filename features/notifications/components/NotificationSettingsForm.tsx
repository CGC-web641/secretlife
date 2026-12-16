"use client";
import { useId, useState } from "react";
import type { ActionResult } from "@/shared/action-result";
import type { NotificationSettingsDto, NotificationSettingsInput } from "@/shared/schemas/notifications";

export type SaveNotificationSettings = (input: NotificationSettingsInput) => Promise<ActionResult<NotificationSettingsDto>>;

/** "+94771234567" → "0771234567", the form staff type. */
const localPhone = (e164: string): string => (e164.startsWith("+94") ? `0${e164.slice(3)}` : e164);

function TextInput({ id, label, hint, error, ...rest }: { id: string; label: string; hint?: string; error?: string | undefined } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <input id={id} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint ${id}-error`} {...rest} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-neutral-600">{hint}</p>}
      <p id={`${id}-error`} className="mt-1 text-xs text-red-700">{error ?? null}</p>
    </div>
  );
}

/** The owner's message settings: support inbox, WhatsApp number, review link, quiet hours, free revisions. */
export function NotificationSettingsForm({ initial, save }: { initial: NotificationSettingsDto; save: SaveNotificationSettings }) {
  const id = useId();
  const [form, setForm] = useState({
    supportEmail: initial.supportEmail, whatsappNumber: localPhone(initial.whatsappNumber), googleReviewUrl: initial.googleReviewUrl ?? "",
    quietHoursEnabled: initial.quietHoursEnabled, freeRevisions: String(initial.freeRevisions),
  });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Readonly<Record<string, readonly string[]>>>({});
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [field]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const result = await save({ ...form, freeRevisions: Number(form.freeRevisions) });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.error.fieldErrors ?? {});
      return setNotice({ text: result.error.message, error: true });
    }
    setErrors({});
    setNotice({ text: "Saved.", error: false });
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="card max-w-xl space-y-4 p-5" noValidate>
      <TextInput id={`${id}-email`} label="Support email" type="email" required autoComplete="off" value={form.supportEmail} onChange={set("supportEmail")} hint="Customers' replies go here, and so do the studio's notices." error={errors["supportEmail"]?.[0]} />
      <TextInput id={`${id}-wa`} label="WhatsApp number" inputMode="tel" required value={form.whatsappNumber} onChange={set("whatsappNumber")} hint="The shop's WhatsApp business number, e.g. 077 123 4567." error={errors["whatsappNumber"]?.[0]} />
      <TextInput id={`${id}-review`} label="Google review link" type="url" value={form.googleReviewUrl} onChange={set("googleReviewUrl")} hint="Leave empty to stop review requests." error={errors["googleReviewUrl"]?.[0]} />
      <TextInput id={`${id}-rev`} label="Free proof revisions" type="number" min={0} max={20} required value={form.freeRevisions} onChange={set("freeRevisions")} hint="Change requests beyond this show a fee warning and alert you." error={errors["freeRevisions"]?.[0]} />
      <div className="flex items-start gap-2">
        <input id={`${id}-quiet`} type="checkbox" className="mt-1 h-4 w-4" checked={form.quietHoursEnabled} onChange={set("quietHoursEnabled")} aria-describedby={`${id}-quiet-hint`} />
        <div>
          <label htmlFor={`${id}-quiet`} className="text-sm font-medium">Quiet hours</label>
          <p id={`${id}-quiet-hint`} className="text-xs text-neutral-600">Hold customer emails sent between 10 pm and 7 am (Sri Lanka time) until 7 am. Payment and order-received emails always go at once.</p>
        </div>
      </div>
      {notice && <p role={notice.error ? "alert" : "status"} className={`text-sm ${notice.error ? "text-red-700" : "text-emerald-800"}`}>{notice.text}</p>}
      <button type="submit" className="abtn-dark" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button>
    </form>
  );
}
