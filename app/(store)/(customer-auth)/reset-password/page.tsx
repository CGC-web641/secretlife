import type { Metadata } from "next";
import Link from "next/link";
import { ResendCode, ResetPasswordForm } from "@/features/customer-auth";
import { loadForPending } from "@/server/http/next-customer";
import { resendResetCodeAction, resetPasswordAction } from "../actions";
import { humanCheckConfig } from "@/server/http/human-check-config";

export const metadata: Metadata = { title: "Set a new password" };

export default async function ResetPasswordPage() {
  const pending = await loadForPending((c, ticket) => c.customers.registration.describePending(ticket, "reset_password"));
  const humanCheck = await humanCheckConfig();
  return (
    <>
      <h1 className="h-display mb-6 text-center text-2xl">Set a new password</h1>
      {pending ? (
        <div className="space-y-6">
          <p className="text-center text-sm text-neutral-700">If <strong>{pending.maskedEmail}</strong> has an account, we&apos;ve sent it a 6-digit code.</p>
          <ResetPasswordForm action={resetPasswordAction} />
          <ResendCode action={resendResetCodeAction} initialAvailableAt={pending.resendAvailableAt} humanCheck={humanCheck} />
        </div>
      ) : (
        <p className="text-center text-sm">
          Your code request has expired. <Link href="/forgot-password" className="link-underline">Ask for a new code</Link>.
        </p>
      )}
    </>
  );
}
