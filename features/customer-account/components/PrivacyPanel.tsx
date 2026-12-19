"use client";
import { useActionState, useEffect } from "react";
import { Field, FormAlert, FormNotice, SubmitButton, type FormAction } from "@/components/ui/form-parts";
import { useCart } from "@/features/cart";

/** Offers the JSON the server returned as a file download (no extra request, no URL to leak). */
function download(json: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "secret-life-my-data.json";
  link.click();
  URL.revokeObjectURL(url);
}

export function ExportDataForm({ action }: { action: FormAction<{ json: string }> }) {
  const [state, formAction, pending] = useActionState(action, null);
  useEffect(() => {
    if (state?.ok) download(state.data.json);
  }, [state]);
  return (
    <form action={formAction} className="space-y-3">
      {state?.ok && <FormNotice>Your data has been downloaded as secret-life-my-data.json.</FormNotice>}
      <FormAlert state={state} />
      <SubmitButton pending={pending} className="btn-outline">Download my data</SubmitButton>
    </form>
  );
}

/** Marketing emails: separate, opt-in consent that can be withdrawn at any time. */
export function MarketingConsentForm({ action, consent, wording }: { action: FormAction; consent: boolean; wording: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-3">
      <p className="text-sm">{wording}</p>
      <p className="text-sm text-neutral-700" role="status">You are currently <strong>{consent ? "subscribed" : "not subscribed"}</strong>.</p>
      <FormAlert state={state} />
      <input type="hidden" name="consent" value={consent ? "off" : "on"} />
      <SubmitButton pending={pending} className="btn-outline">{consent ? "Stop marketing emails" : "Send me marketing emails"}</SubmitButton>
    </form>
  );
}

/** Deleting the account needs the password and the word DELETE typed out. */
export function DeleteAccountForm({ action, whatsappUrl }: { action: FormAction; whatsappUrl: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  const { clear } = useCart();
  const blocked = state && !state.ok && state.error.code === "CONFLICT";
  return (
    <form action={formAction} onSubmit={clear} className="space-y-4" noValidate>
      <FormAlert state={state} />
      {blocked && <p className="text-sm"><a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="link-underline">Message us on WhatsApp</a></p>}
      <Field name="password" label="Your password" type="password" autoComplete="current-password" state={state} />
      <Field name="confirmation" label="Type DELETE to confirm" autoComplete="off" state={state} />
      <SubmitButton pending={pending} className="btn-primary">Delete my account</SubmitButton>
    </form>
  );
}
