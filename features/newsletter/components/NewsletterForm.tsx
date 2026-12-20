"use client";
import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import type { FormAction } from "@/components/ui/form-parts";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import type { ActionResult } from "@/shared/action-result";
import type { HumanCheckConfig } from "@/shared/human-check";
import { CURRENT_NEWSLETTER_CONSENT } from "@/shared/legal/terms-versions";

export type LoadHumanCheck = () => Promise<ActionResult<HumanCheckConfig | null>>;

const CHECK_FAILED = "The security check couldn't load. Reload the page and try again.";

/**
 * The bot check, loaded only once someone uses the form, so other visitors download nothing extra.
 * Submitting before it has passed waits for it, then submits by itself.
 */
function useHumanCheck(load: LoadHumanCheck, submit: () => void) {
  const progress = useRef({ started: false, passed: false, queued: false });
  const [config, setConfig] = useState<HumanCheckConfig | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);

  const onVerified = () => {
    const { queued } = progress.current;
    progress.current = { started: true, passed: true, queued: false };
    setWaiting(false);
    setFailed(false);
    if (queued) submit();
  };
  const onFailed = () => {
    progress.current = { started: false, passed: false, queued: false };
    setWaiting(false);
    setFailed(true);
  };
  const start = async () => {
    if (progress.current.started) return;
    progress.current.started = true;
    const result = await load().catch(() => null);
    if (!result?.ok) onFailed();
    else if (result.data) setConfig(result.data);
    else onVerified(); // Turnstile is off (local development).
  };
  const onSubmit = (e: React.FormEvent) => {
    if (progress.current.passed) {
      progress.current.passed = config === null; // A token works once; the widget fetches another.
      return;
    }
    e.preventDefault();
    progress.current.queued = true;
    setWaiting(true);
    void start();
  };
  return { config, waiting, failed, start, onSubmit, onVerified, onFailed };
}

/** Newsletter sign-up, a paper pill on the dark footer. The server emails a link to confirm the address. */
export function NewsletterForm({ subscribe, loadCheck }: { subscribe: FormAction; loadCheck: LoadHumanCheck }) {
  const [state, action, pending] = useActionState(subscribe, null);
  const [email, setEmail] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const check = useHumanCheck(loadCheck, () => form.current?.requestSubmit());
  if (state?.ok) return <p className="mt-5 text-sm text-ivory" role="status">Almost there! Check your inbox and click the link to confirm.</p>;
  const refusal = state ? (state.error.fieldErrors?.["email"]?.[0] ?? state.error.message) : null;
  return (
    <form ref={form} action={action} onFocus={() => void check.start()} onSubmit={check.onSubmit} className="mt-5 max-w-md">
      <div className="flex rounded-full border border-line bg-paper p-1 focus-within:ring-2 focus-within:ring-brass">
        <label htmlFor="newsletter-email" className="sr-only">Email address</label>
        <input id="newsletter-email" name="email" type="email" required maxLength={254} autoComplete="email" placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} aria-describedby="newsletter-consent newsletter-error" className="min-w-0 flex-1 rounded-full bg-transparent py-2.5 pl-5 pr-3 text-sm text-ink outline-none" />
        <button type="submit" disabled={pending || check.waiting} className="shrink-0 rounded-full bg-burgundy px-5 py-2.5 text-xs font-medium uppercase tracking-[0.12em] text-ivory transition hover:bg-ink disabled:opacity-60 sm:px-6">{check.waiting ? "Checking…" : <>Subscribe <span aria-hidden>•</span></>}</button>
      </div>
      {/* Honeypot: people never see or reach it. */}
      <div hidden><label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {check.config && <div className="mt-3"><TurnstileWidget config={check.config} resetKey={state} onVerified={check.onVerified} onFailed={check.onFailed} /></div>}
      <p id="newsletter-error" role="alert" className="mt-2 text-sm text-ivory empty:hidden">{check.failed ? CHECK_FAILED : refusal}</p>
      <p id="newsletter-consent" className="mt-3 text-xs leading-relaxed">{CURRENT_NEWSLETTER_CONSENT.text} <Link href="/pages/privacy" className="underline hover:text-ivory">Privacy</Link></p>
    </form>
  );
}
