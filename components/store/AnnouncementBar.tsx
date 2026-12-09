"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

const messages = [
  "Get free delivery on all orders over Rs 12,000!",
  "Free digital proof before every print",
  "Need it for a special date? Tell us at checkout",
];

export function AnnouncementBar() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setI((x) => (x + 1) % messages.length), 5000);
    return () => clearInterval(t);
  }, [paused]);

  const go = (d: number) => { setManual(true); setI((x) => (x + d + messages.length) % messages.length); };
  const arrow = "grid h-10 w-10 shrink-0 place-items-center opacity-80 hover:opacity-100";

  return (
    <section aria-label="Announcements" className="bg-ink text-white" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="mx-auto flex h-10 max-w-3xl items-center justify-between px-1">
        <button onClick={() => go(-1)} aria-label="Previous announcement" className={arrow}><ChevronLeft size={16} /></button>
        {/* Only announce changes the visitor asked for, not the automatic rotation every 5 seconds. */}
        <p className="text-center text-[10px] uppercase tracking-[0.12em] md:text-xs md:tracking-[0.25em]" aria-live={manual ? "polite" : "off"}>
          {/* Keep "Rs" in normal case inside the upper-case bar. */}
          {(messages[i] ?? "").split(/(Rs [\d,]+)/).map((part, k) => (k % 2 ? <span key={k} className="normal-case">{part}</span> : part))}
        </p>
        <button onClick={() => go(1)} aria-label="Next announcement" className={arrow}><ChevronRight size={16} /></button>
      </div>
    </section>
  );
}
