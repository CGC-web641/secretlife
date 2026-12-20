"use client";
import Link from "next/link";
import { useState } from "react";
import type { ActionResult } from "@/shared/action-result";

type NewsletterLinkProps = {
  readonly heading: string;
  readonly text: string;
  readonly button: string;
  /** Shown once it worked. */
  readonly done: string;
  readonly action: () => Promise<ActionResult<{ readonly done: boolean }>>;
};

/** The page a link in a marketing email opens: one button that confirms or unsubscribes. */
export function NewsletterLink({ heading, text, button, done, action }: NewsletterLinkProps) {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ readonly ok: boolean; readonly message: string } | null>(null);
  const go = async () => {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (!result.ok) setOutcome({ ok: false, message: result.error.message });
    else setOutcome(result.data.done ? { ok: true, message: done } : { ok: false, message: "This link isn't valid any more. Use the newest email from us, or message us and we'll help." });
  };
  return (
    <div className="mx-auto max-w-xl px-5 py-20 text-center md:py-28">
      <h1 className="h-display text-4xl md:text-5xl">{heading}</h1>
      {!outcome?.ok && <p className="mt-5 leading-[1.75] text-stone">{text}</p>}
      <p role="status" className={`mt-5 ${outcome?.ok ? "" : "text-burgundy"}`}>{outcome?.message}</p>
      <div className="mt-8">
        {outcome?.ok
          ? <Link href="/" className="btn-primary">Back to the shop</Link>
          : <button type="button" className="btn-primary" disabled={busy} onClick={() => void go()}>{button}</button>}
      </div>
    </div>
  );
}
