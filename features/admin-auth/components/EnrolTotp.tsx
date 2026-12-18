"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Download, Printer } from "lucide-react";
import { Field, FormAlert, SubmitButton, type FormAction } from "@/components/ui/form-parts";

/** Shows the ten recovery codes once, with download and print. */
export function RecoveryCodes({ codes }: { codes: readonly string[] }) {
  const download = (): void => {
    const text = `Secret Life admin recovery codes\nEach code works once. Keep them somewhere safe.\n\n${codes.join("\n")}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "secret-life-recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section aria-labelledby="codes-title" className="space-y-4">
      <h2 id="codes-title" className="text-lg font-semibold">Save your recovery codes</h2>
      <p className="text-sm text-neutral-700">
        If you lose your phone, each of these codes lets you sign in once. They won&apos;t be shown again.
      </p>
      <ol className="grid grid-cols-1 gap-2 rounded-lg border bg-neutral-50 p-4 font-mono text-sm sm:grid-cols-2">
        {codes.map((code) => <li key={code}>{code}</li>)}
      </ol>
      <div className="flex flex-wrap gap-2 print:hidden">
        <button type="button" onClick={download} className="abtn-light"><Download size={16} aria-hidden /> Download</button>
        <button type="button" onClick={() => window.print()} className="abtn-light"><Printer size={16} aria-hidden /> Print</button>
      </div>
      <Link href="/admin" className="abtn-dark w-full justify-center print:hidden">I&apos;ve saved them. Continue</Link>
    </section>
  );
}

/** Confirms 2FA setup with the first code from the app, then shows the recovery codes. */
export function EnrolTotpForm({ action, secret }: { action: FormAction<{ recoveryCodes: readonly string[] }>; secret: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  if (state?.ok) return <RecoveryCodes codes={state.data.recoveryCodes} />;
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer font-medium">Can&apos;t scan? Enter the key instead</summary>
        <p className="mt-2 text-neutral-700">In your app choose &ldquo;Enter a setup key&rdquo;, then type:</p>
        <p className="mt-1 break-all font-mono text-base tracking-wider">{secret.replace(/(.{4})/g, "$1 ").trim()}</p>
      </details>
      <FormAlert state={state} />
      <Field name="code" label="6-digit code from the app" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9 ]*" maxLength={7} state={state} />
      <SubmitButton pending={pending}>Turn on two-step verification</SubmitButton>
    </form>
  );
}
