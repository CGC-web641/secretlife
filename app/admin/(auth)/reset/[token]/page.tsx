import type { Metadata } from "next";
import { SetPasswordForm } from "@/features/admin-auth";
import { resetPasswordAction } from "@/app/admin/(auth)/actions";

export const metadata: Metadata = { title: "Choose a new password" };

type Props = { params: Promise<{ token: string }> };

export default async function ResetPasswordPage({ params }: Props) {
  const { token } = await params;
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">Choose a new password</h1>
      <p className="mb-6 text-sm text-neutral-700">You&apos;ll be signed out everywhere and can then sign in with the new password.</p>
      <SetPasswordForm action={resetPasswordAction} token={token} submitLabel="Change password" />
    </>
  );
}
