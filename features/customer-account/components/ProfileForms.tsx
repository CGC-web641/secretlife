"use client";
import { useActionState } from "react";
import { Field, FormAlert, FormNotice, SubmitButton, type FormAction } from "@/components/ui/form-parts";
import { OtpField } from "@/features/customer-auth";

const BUTTON = "btn-outline";

export function NameForm({ action, fullName }: { action: FormAction; fullName: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state?.ok && <FormNotice>Your name has been updated.</FormNotice>}
      <FormAlert state={state} />
      <Field name="fullName" label="Full name" autoComplete="name" defaultValue={fullName} state={state} />
      <SubmitButton pending={pending} className={BUTTON}>Save name</SubmitButton>
    </form>
  );
}

/**
 * Two steps: new address + current password (a code goes to the new address), then the code.
 * The old address is told about the change once it's done.
 */
export function EmailChangeForms({ requestAction, confirmAction }: { requestAction: FormAction<{ newEmail: string }>; confirmAction: FormAction }) {
  const [requested, requestFormAction, requesting] = useActionState(requestAction, null);
  const [confirmed, confirmFormAction, confirming] = useActionState(confirmAction, null);
  if (requested?.ok) {
    return (
      <form action={confirmFormAction} className="space-y-4" noValidate>
        <FormNotice>We&apos;ve sent a code to {requested.data.newEmail}. Enter it to finish the change.</FormNotice>
        <FormAlert state={confirmed} />
        <input type="hidden" name="newEmail" value={requested.data.newEmail} />
        <OtpField state={confirmed} />
        <SubmitButton pending={confirming} className={BUTTON}>Confirm new email</SubmitButton>
      </form>
    );
  }
  return (
    <form action={requestFormAction} className="space-y-4" noValidate>
      <FormAlert state={requested} />
      <Field name="newEmail" label="New email" type="email" autoComplete="email" state={requested} />
      <Field name="password" label="Current password" type="password" autoComplete="current-password" state={requested} />
      <SubmitButton pending={requesting} className={BUTTON}>Send a code</SubmitButton>
    </form>
  );
}
