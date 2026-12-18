import type { Metadata } from "next";

// Sign-in screens: private, never indexed, never cached (they read cookies, so Next renders them per request).
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** A narrow centred column inside the storefront chrome. */
export default function CustomerAuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-md px-4 py-12 md:py-16">{children}</div>;
}
