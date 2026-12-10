import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SecondStepForm } from "@/features/admin-auth";
import { ADMIN_LOGIN_PATH, loadForPendingSession } from "@/server/http/next-admin";
import { verifyRecoveryCodeAction, verifyTotpAction } from "../actions";

export const metadata: Metadata = { title: "Two-step verification" };

export default async function AdminTwoFactorPage() {
  const step = await loadForPendingSession((container, raw) => container.auth.mfa.pendingStep(raw));
  if (step === null) redirect(ADMIN_LOGIN_PATH);
  if (step === "enrol_totp") redirect("/admin/2fa/setup");
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Two-step verification</h1>
      <SecondStepForm totpAction={verifyTotpAction} recoveryAction={verifyRecoveryCodeAction} />
    </>
  );
}
