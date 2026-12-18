"use client";
import Link from "next/link";
import { useActionState } from "react";
import { CheckboxField, Field, FormAlert, FormNotice, SelectField, SubmitButton, type FormAction } from "@/components/ui/form-parts";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { SRI_LANKA_DISTRICTS } from "@/shared/districts";
import type { HumanCheckConfig } from "@/shared/human-check";

const PRIMARY = "btn-primary w-full";
const PASSWORD_HINT = "At least 12 characters. A short phrase is easy to remember. Common passwords and your email aren't allowed.";

/** The code field: one input, numeric keypad, and the browser's one-time-code autofill. */
export function OtpField({ state }: { state: Parameters<typeof Field>[0]["state"] }) {
  return (
    <Field name="code" label="6-digit code" hint="Check your inbox (and spam folder). The code works for 10 minutes."
      autoComplete="one-time-code" inputMode="numeric" pattern="[0-9 -]*" maxLength={7} state={state} autoFocus />
  );
}

/** "Sign in" and "Create account" as tabs, so checkout offers both on one screen. */
export function AuthTabs({ active, returnTo }: { active: "login" | "register"; returnTo: string }) {
  const query = `?returnTo=${encodeURIComponent(returnTo)}`;
  const tab = (key: "login" | "register", href: string, label: string) => (
    <Link href={`${href}${query}`} aria-current={active === key ? "page" : undefined}
      className={`flex min-h-11 flex-1 items-center justify-center border-b-2 text-xs uppercase tracking-[0.2em] ${active === key ? "border-ink text-ink" : "border-transparent text-neutral-600 hover:text-ink"}`}>
      {label}
    </Link>
  );
  return (
    <nav aria-label="Sign in or create an account" className="mb-6 flex">
      {tab("login", "/login", "Sign in")}
      {tab("register", "/register", "Create account")}
    </nav>
  );
}

export function LoginForm({ action, returnTo, notice, humanCheck }: { action: FormAction; returnTo: string; notice?: string; humanCheck?: HumanCheckConfig | null }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      {notice && <FormNotice>{notice}</FormNotice>}
      <FormAlert state={state} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <Field name="email" label="Email" type="email" autoComplete="email" state={state} autoFocus />
      <Field name="password" label="Password" type="password" autoComplete="current-password" state={state} />
      <TurnstileWidget config={humanCheck} resetKey={state} />
      <SubmitButton pending={pending} className={PRIMARY}>Sign in</SubmitButton>
      <p className="text-center text-sm"><Link href="/forgot-password" className="link-underline">Forgot your password?</Link></p>
    </form>
  );
}

export function RegisterForm({ action, returnTo, marketingText, humanCheck }: { action: FormAction; returnTo: string; marketingText: string; humanCheck?: HumanCheckConfig | null }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <Field name="fullName" label="Full name" autoComplete="name" state={state} autoFocus />
      <Field name="email" label="Email" type="email" autoComplete="email" hint="We'll send a 6-digit code to confirm it." state={state} />
      <Field name="password" label="Password" type="password" autoComplete="new-password" hint={PASSWORD_HINT} state={state} />
      <fieldset className="space-y-4">
        <legend className="mb-2 text-sm font-medium">Delivery address</legend>
        <Field name="line1" label="Street address" autoComplete="address-line1" state={state} />
        <Field name="line2" label="Apartment, floor (optional)" autoComplete="address-line2" required={false} state={state} />
        <Field name="city" label="City or town" autoComplete="address-level2" state={state} />
        <SelectField name="district" label="District" options={SRI_LANKA_DISTRICTS} defaultValue="Colombo" state={state} />
        <Field name="postalCode" label="Postal code (optional)" autoComplete="postal-code" inputMode="numeric" maxLength={5} required={false} state={state} />
      </fieldset>
      <CheckboxField name="acceptTerms" required state={state}>
        I agree to the <Link href="/pages/terms" className="link-underline" target="_blank">Terms of Sale</Link> and the{" "}
        <Link href="/pages/privacy" className="link-underline" target="_blank">Privacy Policy</Link>.
      </CheckboxField>
      <CheckboxField name="marketing" state={state}>{marketingText}</CheckboxField>
      <TurnstileWidget config={humanCheck} resetKey={state} />
      <SubmitButton pending={pending} className={PRIMARY}>Create account</SubmitButton>
    </form>
  );
}

export function VerifyEmailForm({ action, returnTo }: { action: FormAction; returnTo: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <OtpField state={state} />
      <SubmitButton pending={pending} className={PRIMARY}>Confirm email</SubmitButton>
    </form>
  );
}

/** Always moves on to the code screen: the answer never says whether the account exists. */
export function ForgotPasswordForm({ action, humanCheck }: { action: FormAction; humanCheck?: HumanCheckConfig | null }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <Field name="email" label="Email" type="email" autoComplete="email" state={state} autoFocus />
      <TurnstileWidget config={humanCheck} resetKey={state} />
      <SubmitButton pending={pending} className={PRIMARY}>Send a code</SubmitButton>
      <p className="text-center text-sm"><Link href="/login" className="link-underline">Back to sign in</Link></p>
    </form>
  );
}

export function ResetPasswordForm({ action }: { action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <OtpField state={state} />
      <Field name="password" label="New password" type="password" autoComplete="new-password" hint={PASSWORD_HINT} state={state} />
      <Field name="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" state={state} />
      <SubmitButton pending={pending} className={PRIMARY}>Set new password</SubmitButton>
    </form>
  );
}
