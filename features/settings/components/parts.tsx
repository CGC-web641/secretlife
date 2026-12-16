"use client";
import { useId, useState } from "react";
import type { ActionResult, FieldErrors } from "@/shared/action-result";
import type { SettingsSaveResultDto, SettingsSection, UpdateSettingsSectionInput } from "@/shared/schemas/settings";

export type SaveSettingsSection = (input: UpdateSettingsSectionInput) => Promise<ActionResult<SettingsSaveResultDto>>;

/** Submit state for one section: busy flag, per-key errors and the announced result. */
export function useSectionSave(section: SettingsSection, save: SaveSettingsSection) {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<{ readonly text: string; readonly error: boolean } | null>(null);
  const submit = async (values: Record<string, unknown>): Promise<void> => {
    setBusy(true);
    const result = await save({ section, values });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.error.fieldErrors ?? {});
      setNotice({ text: result.error.message, error: true });
      return;
    }
    setErrors({});
    setNotice({ text: result.data.changed.length === 0 ? "Nothing changed." : "Saved.", error: false });
  };
  return { busy, errors, notice, submit };
}

type InputProps = { label: string; hint?: string; error?: string | undefined } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "id">;

/** A labelled input; the hint and error are tied to it with aria-describedby. */
export function TextField({ label, hint, error, ...rest }: InputProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <input id={id} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint ${id}-error`} {...rest} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-neutral-600">{hint}</p>}
      <p id={`${id}-error`} className="mt-1 text-xs text-red-700">{error ?? null}</p>
    </div>
  );
}

export function CheckField({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input id={id} type="checkbox" className="mt-1 h-4 w-4" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-describedby={hint ? `${id}-hint` : undefined} />
      <div>
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        {hint && <p id={`${id}-hint`} className="text-xs text-neutral-600">{hint}</p>}
      </div>
    </div>
  );
}

/** A section card with its heading, fields, result message and save button. */
export function SectionCard({ id, title, description, busy, notice, onSubmit, children }: {
  id: string; title: string; description: string; busy: boolean; notice: { readonly text: string; readonly error: boolean } | null;
  onSubmit: () => void; children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="card scroll-mt-20 p-5">
      <h2 id={`${id}-title`} className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-neutral-600">{description}</p>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="mt-4 max-w-xl space-y-4" noValidate>
        {children}
        <p role={notice?.error ? "alert" : "status"} className={`text-sm ${notice?.error ? "text-red-700" : "text-emerald-800"}`}>{notice?.text ?? null}</p>
        <button type="submit" className="abtn-dark" disabled={busy}>{busy ? "Saving…" : `Save ${title.toLowerCase()}`}</button>
      </form>
    </section>
  );
}

/** "+94771234567" → "0771234567", the form staff type. */
export const localPhone = (e164: string): string => (e164.startsWith("+94") ? `0${e164.slice(3)}` : e164);
/** Cents → rupees for an input ("40000" → "400"). */
export const rupees = (cents: number): string => (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
/** Rupees typed by staff → cents; non-numbers pass through for the server to reject. */
export const toCents = (value: string): number | string => {
  const n = Number(value);
  return value.trim() === "" || Number.isNaN(n) ? value : Math.round(n * 100);
};
