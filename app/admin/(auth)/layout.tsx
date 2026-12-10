import { Logo } from "@/components/ui/Logo";

/** Centered card for sign-in, 2FA, invite and reset pages (no admin chrome, no guard). */
export default function AdminAuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-neutral-50 px-4 py-10">
      <main className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <div className="card p-6 sm:p-8">{children}</div>
      </main>
    </div>
  );
}
