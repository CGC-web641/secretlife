import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/features/customer-auth";
import { requestPasswordResetAction } from "../actions";
import { humanCheckConfig } from "@/server/http/human-check-config";

export const metadata: Metadata = { title: "Forgot your password" };

export default async function ForgotPasswordPage() {
  return (
    <>
      <h1 className="h-display mb-4 text-center text-2xl">Forgot your password?</h1>
      <p className="mb-6 text-center text-sm text-neutral-700">Enter your email. If you have an account, we&apos;ll send you a code to set a new password.</p>
      <ForgotPasswordForm action={requestPasswordResetAction} humanCheck={await humanCheckConfig()} />
    </>
  );
}
