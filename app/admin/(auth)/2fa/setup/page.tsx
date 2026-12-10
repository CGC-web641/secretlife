import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { encode } from "uqr";
import { QrCode } from "@/components/ui/QrCode";
import { EnrolTotpForm } from "@/features/admin-auth";
import { ADMIN_LOGIN_PATH, loadForPendingSession } from "@/server/http/next-admin";
import { confirmEnrolmentAction } from "@/app/admin/(auth)/actions";

export const metadata: Metadata = { title: "Set up two-step verification" };

export default async function AdminTwoFactorSetupPage() {
  const setup = await loadForPendingSession(async (container, raw) => {
    const step = await container.auth.mfa.pendingStep(raw);
    return step === "enrol_totp" ? container.auth.mfa.beginTotpEnrolment(raw) : step;
  });
  if (setup === null) redirect(ADMIN_LOGIN_PATH);
  if (setup === "totp") redirect("/admin/2fa");
  // The QR code is drawn here on the server: the secret never goes to a third-party service.
  const { data } = encode(setup.otpauthUri, { ecc: "M" });
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">Set up two-step verification</h1>
      <p className="mb-6 text-sm text-neutral-700">
        Every staff account needs it. Scan this code with an authenticator app (Google Authenticator, Microsoft Authenticator,
        1Password or similar), then enter the 6-digit code it shows.
      </p>
      <div className="mb-6 flex justify-center">
        <QrCode modules={data} label="QR code for your authenticator app. If you can't scan it, use the setup key below." />
      </div>
      <EnrolTotpForm action={confirmEnrolmentAction} secret={setup.secretForManualEntry} />
    </>
  );
}
