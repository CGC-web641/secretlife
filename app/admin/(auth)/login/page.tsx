import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/features/admin-auth";
import { currentAdmin } from "@/server/http/next-admin";
import { loginAction } from "../actions";
import { humanCheckConfig } from "@/server/http/human-check-config";

export const metadata: Metadata = { title: "Staff sign in" };

type Props = { searchParams: Promise<{ reset?: string }> };

export default async function AdminLoginPage({ searchParams }: Props) {
  if (await currentAdmin()) redirect("/admin");
  const { reset } = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Staff sign in</h1>
      <LoginForm action={loginAction} humanCheck={await humanCheckConfig()} {...(reset === "1" ? { notice: "Your password was changed. Sign in with the new one." } : {})} />
    </>
  );
}
