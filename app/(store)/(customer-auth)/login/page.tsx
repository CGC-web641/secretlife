import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthTabs, LoginForm } from "@/features/customer-auth";
import { currentCustomer } from "@/server/http/next-customer";
import { safeReturnTo } from "@/shared/return-to";
import { loginAction } from "../actions";
import { humanCheckConfig } from "@/server/http/human-check-config";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<{ returnTo?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const returnTo = safeReturnTo((await searchParams).returnTo);
  if (await currentCustomer()) redirect(returnTo);
  const notice = returnTo === "/checkout" ? "Sign in or create an account to check out. Your cart is kept." : undefined;
  return (
    <>
      <h1 className="h-display mb-8 text-center text-4xl">Sign in</h1>
      <AuthTabs active="login" returnTo={returnTo} />
      <LoginForm action={loginAction} returnTo={returnTo} humanCheck={await humanCheckConfig()} {...(notice ? { notice } : {})} />
    </>
  );
}
