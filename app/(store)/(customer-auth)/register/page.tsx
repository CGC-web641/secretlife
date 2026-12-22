import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthTabs, RegisterForm } from "@/features/customer-auth";
import { currentCustomer } from "@/server/http/next-customer";
import { CURRENT_MARKETING_CONSENT } from "@/shared/legal/terms-versions";
import { safeReturnTo } from "@/shared/return-to";
import { registerAction } from "../actions";
import { humanCheckConfig } from "@/server/http/human-check-config";

export const metadata: Metadata = { title: "Create an account" };

type Props = { searchParams: Promise<{ returnTo?: string }> };

export default async function RegisterPage({ searchParams }: Props) {
  const returnTo = safeReturnTo((await searchParams).returnTo);
  if (await currentCustomer()) redirect(returnTo);
  return (
    <>
      <h1 className="h-display mb-8 text-center text-4xl">Create an account</h1>
      <AuthTabs active="register" returnTo={returnTo} />
      <RegisterForm action={registerAction} returnTo={returnTo} marketingText={CURRENT_MARKETING_CONSENT.text} humanCheck={await humanCheckConfig()} />
    </>
  );
}
