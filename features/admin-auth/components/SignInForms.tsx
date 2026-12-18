"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Field, FormAlert, FormNotice, SubmitButton, type FormAction } from "@/components/ui/form-parts";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import type { HumanCheckConfig } from "@/shared/human-check";

/** Step 1: email and password. */
export function LoginForm({ action, notice, humanCheck }: { action: FormAction; notice?: string; humanCheck?: HumanCheckConfig | null }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      {notice && <FormNotice>{notice}</FormNotice>}
      <FormAlert state={state} />
      <Field name="email" label="Email" type="email" autoComplete="username" state={state} autoFocus />
      <Field name="password" label="Password" type="password" autoComplete="current-password" state={state} />
      <TurnstileWidget config={humanCheck} resetKey={state} />
      <SubmitButton pending={pending}>Sign in</SubmitButton>
      <p className="text-center text-sm"><Link href="/admin/forgot-password" className="underline">Forgot your password?</Link></p>
    </form>
  );
}

/** Step 2: authenticator code, or a recovery code instead. */
export function SecondStepForm({ totpAction, recoveryAction }: { totpAction: FormAction; recoveryAction: FormAction }) {
  const [useRecovery, setUseRecovery] = useState(false);
  const [totpState, totpFormAction, totpPending] = useActionState(totpAction, null);
  const [recoveryState, recoveryFormAction, recoveryPending] = useActionState(recoveryAction, null);
  return useRecovery ? (
    <form action={recoveryFormAction} className="space-y-4" noValidate>
      <FormAlert state={recoveryState} />
      <Field name="code" label="Recovery code" hint="One of the ten codes you saved when you set up two-step verification. Each works once."
        autoComplete="off" maxLength={40} state={recoveryState} autoFocus />
      <SubmitButton pending={recoveryPending}>Verify</SubmitButton>
      <button type="button" onClick={() => setUseRecovery(false)} className="w-full text-center text-sm underline">Use my authenticator app instead</button>
    </form>
  ) : (
    <form action={totpFormAction} className="space-y-4" noValidate>
      <FormAlert state={totpState} />
      <Field name="code" label="6-digit code" hint="Open your authenticator app and enter the code for Secret Life Admin."
        autoComplete="one-time-code" inputMode="numeric" pattern="[0-9 ]*" maxLength={7} state={totpState} autoFocus />
      <SubmitButton pending={totpPending}>Verify</SubmitButton>
      <button type="button" onClick={() => setUseRecovery(true)} className="w-full text-center text-sm underline">Use a recovery code</button>
    </form>
  );
}

/** Asks for a reset link; the answer is the same whether or not the account exists. */
export function ForgotPasswordForm({ action, humanCheck }: { action: FormAction; humanCheck?: HumanCheckConfig | null }) {
  const [state, formAction, pending] = useActionState(action, null);
  if (state?.ok) {
    return <FormNotice>If that email belongs to an active staff account, we&apos;ve sent a reset link. It works for 30 minutes.</FormNotice>;
  }
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <Field name="email" label="Email" type="email" autoComplete="username" state={state} autoFocus />
      <TurnstileWidget config={humanCheck} resetKey={state} />
      <SubmitButton pending={pending}>Send reset link</SubmitButton>
      <p className="text-center text-sm"><Link href="/admin/login" className="underline">Back to sign in</Link></p>
    </form>
  );
}

/** Sets a password from an invite or reset link. The token travels as a hidden field. */
export function SetPasswordForm({ action, token, submitLabel }: { action: FormAction; token: string; submitLabel: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="token" value={token} />
      <Field name="password" label="New password" type="password" autoComplete="new-password"
        hint="At least 12 characters. A short phrase is easy to remember. Common passwords and your email aren't allowed." state={state} autoFocus />
      <Field name="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" state={state} />
      <SubmitButton pending={pending}>{submitLabel}</SubmitButton>
    </form>
  );
}
