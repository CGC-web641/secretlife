"use client";
import { useActionState } from "react";
import { Field, FormAlert, FormNotice, SubmitButton, type FormAction } from "@/components/ui/form-parts";
import { useCart } from "@/features/cart";
import { formatDateTime } from "@/lib/format";

export interface SessionView {
  readonly id: string;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly userAgent: string | null;
  readonly current: boolean;
}

export function ChangePasswordForm({ action }: { action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state?.ok && <FormNotice>Your password has been changed. Other devices have been signed out.</FormNotice>}
      <FormAlert state={state} />
      <Field name="currentPassword" label="Current password" type="password" autoComplete="current-password" state={state} />
      <Field name="newPassword" label="New password" type="password" autoComplete="new-password"
        hint="At least 12 characters. Common passwords and your email aren't allowed." state={state} />
      <Field name="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" state={state} />
      <SubmitButton pending={pending} className="btn-outline">Change password</SubmitButton>
    </form>
  );
}

function RevokeButton({ action, sessionId }: { action: FormAction; sessionId: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction}>
      <input type="hidden" name="sessionId" value={sessionId} />
      <button type="submit" disabled={pending} className="min-h-10 text-xs uppercase tracking-[0.2em] underline underline-offset-4">Sign out</button>
      {state && !state.ok && <FormAlert state={state} />}
    </form>
  );
}

/** Where the customer is signed in, with sign out per device or everywhere. */
export function SessionsList({ sessions, revokeAction, logoutAllAction }: { sessions: readonly SessionView[]; revokeAction: FormAction; logoutAllAction: FormAction }) {
  const [state, formAction, pending] = useActionState(logoutAllAction, null);
  const { clear } = useCart();
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
        {sessions.map((session) => (
          <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <div>
              <p>{session.userAgent ?? "Unknown browser"}{session.current && <span className="ml-2 text-blush-deep">This device</span>}</p>
              <p className="text-neutral-600">Signed in {formatDateTime(session.createdAt)} · last active {formatDateTime(session.lastSeenAt)}</p>
            </div>
            {!session.current && <RevokeButton action={revokeAction} sessionId={session.id} />}
          </li>
        ))}
      </ul>
      <form action={formAction} onSubmit={clear} className="space-y-2">
        <FormAlert state={state} />
        <SubmitButton pending={pending} className="btn-outline">Sign out of all devices</SubmitButton>
      </form>
    </div>
  );
}
