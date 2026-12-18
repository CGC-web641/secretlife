import type { Metadata } from "next";
import { SetPasswordForm } from "@/features/admin-auth";
import { acceptInviteAction } from "@/app/admin/(auth)/actions";

export const metadata: Metadata = { title: "Accept your invite" };

type Props = { params: Promise<{ token: string }> };

/** The token is checked when the form is submitted, so an expired link shows its error there. */
export default async function AcceptInvitePage({ params }: Props) {
  const { token } = await params;
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">Welcome to Secret Life</h1>
      <p className="mb-6 text-sm text-neutral-700">Choose a password. Next you&apos;ll set up two-step verification on your phone.</p>
      <SetPasswordForm action={acceptInviteAction} token={token} submitLabel="Set password" />
    </>
  );
}
