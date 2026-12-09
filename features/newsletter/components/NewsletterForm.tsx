"use client";
import { useState } from "react";

/** UI-only sign-up: confirms in place instead of reloading the page. Connect to the email provider later. */
export function NewsletterForm() {
  const [done, setDone] = useState(false);
  if (done) return <p className="mt-4 text-sm text-sage-deep" role="status">Thank you! You&apos;re on the list.</p>;
  return (
    <form className="mt-4 flex border-b border-ink" onSubmit={(e) => { e.preventDefault(); setDone(true); }}>
      <label htmlFor="newsletter-email" className="sr-only">Email address</label>
      <input id="newsletter-email" type="email" required autoComplete="email" placeholder="Your email" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none placeholder:text-neutral-600" />
      <button type="submit" className="py-3 pl-3 text-xs uppercase tracking-[0.2em]">Subscribe</button>
    </form>
  );
}
