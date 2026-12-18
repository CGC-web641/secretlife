import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/features/admin-auth";
import { requestPasswordResetAction } from "../actions";
import { humanCheckConfig } from "@/server/http/human-check-config";

export const metadata: Metadata = { title: "Reset your password" };

export default async function ForgotPasswordPage() {
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Reset your password</h1>
      <ForgotPasswordForm action={requestPasswordResetAction} humanCheck={await humanCheckConfig()} />
    </>
  );
}
