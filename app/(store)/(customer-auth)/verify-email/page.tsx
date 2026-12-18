import type { Metadata } from "next";
import Link from "next/link";
import { ResendCode, VerifyEmailForm } from "@/features/customer-auth";
import { loadForPending } from "@/server/http/next-customer";
import { safeReturnTo } from "@/shared/return-to";
import { resendVerifyCodeAction, verifyEmailAction } from "../actions";
import { humanCheckConfig } from "@/server/http/human-check-config";

export const metadata: Metadata = { title: "Confirm your email" };

type Props = { searchParams: Promise<{ returnTo?: string }> };

export default async function VerifyEmailPage({ searchParams }: Props) {
  const returnTo = safeReturnTo((await searchParams).returnTo);
  const pending = await loadForPending((c, ticket) => c.customers.registration.describePending(ticket, "verify_email"));
  const humanCheck = await humanCheckConfig();
  return (
    <>
      <h1 className="h-display mb-6 text-center text-2xl">Confirm your email</h1>
      {pending ? (
        <div className="space-y-6">
          <p className="text-center text-sm text-neutral-700">We&apos;ve sent a 6-digit code to <strong>{pending.maskedEmail}</strong>.</p>
          <VerifyEmailForm action={verifyEmailAction} returnTo={returnTo} />
          <ResendCode action={resendVerifyCodeAction} initialAvailableAt={pending.resendAvailableAt} humanCheck={humanCheck} />
        </div>
      ) : (
        <p className="text-center text-sm">
          Your code request has expired. <Link href={`/login?returnTo=${encodeURIComponent(returnTo)}`} className="link-underline">Sign in again</Link> to get a new code.
        </p>
      )}
    </>
  );
}
