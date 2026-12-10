"use client";
import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { ActionState } from "@/shared/action-result";

/** A server action usable with `useActionState`. */
export type FormAction<T = unknown> = (state: ActionState<T>, formData: FormData) => Promise<ActionState<T>>;

export function fieldErrors(state: ActionState, name: string): readonly string[] {
  if (!state || state.ok) return [];
  return state.error.fieldErrors?.[name] ?? [];
}

/** Error summary, announced to screen readers (WCAG 3.3.1, 4.1.3). */
export function FormAlert({ state }: { state: ActionState }) {
  const message = state && !state.ok ? state.error.message : "";
  return (
    <div role="alert" aria-live="assertive" className={message ? "rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" : "sr-only"}>
      {message}
    </div>
  );
}

export function FormNotice({ children }: { children: React.ReactNode }) {
  return <p role="status" className="rounded-lg border border-sage-deep/30 bg-sage/10 p-3 text-sm text-neutral-800">{children}</p>;
}

type FieldProps = {
  name: string;
  label: string;
  state: ActionState;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  hint?: string;
  required?: boolean;
  inputMode?: "numeric" | "text";
  pattern?: string;
  maxLength?: number;
  autoFocus?: boolean;
  defaultValue?: string;
};

/** Labelled input with hint and field errors linked through aria-describedby. */
export function Field({ name, label, state, type = "text", hint, required = true, ...rest }: FieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const errors = fieldErrors(state, name);
  const describedBy = [hint ? `${id}-hint` : "", errors.length ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
  const isPassword = type === "password";
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {hint && <p id={`${id}-hint`} className="text-xs text-neutral-600">{hint}</p>}
      <div className="relative">
        <input
          id={id} name={name} type={isPassword && visible ? "text" : type} required={required}
          aria-invalid={errors.length > 0 || undefined} aria-describedby={describedBy}
          className={`input ${isPassword ? "pr-12" : ""}`} {...rest}
        />
        {isPassword && (
          <button type="button" onClick={() => setVisible((v) => !v)} aria-pressed={visible}
            aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-neutral-600 hover:text-ink">
            {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
          </button>
        )}
      </div>
      {errors.length > 0 && (
        <ul id={`${id}-error`} className="space-y-0.5 text-sm text-red-700">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
      )}
    </div>
  );
}

export function SubmitButton({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={pending} aria-disabled={pending} className="abtn-dark w-full justify-center">
      {pending ? "Please wait…" : children}
    </button>
  );
}
