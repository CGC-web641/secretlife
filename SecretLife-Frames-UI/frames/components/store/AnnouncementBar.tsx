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
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % messages.length), 5000);
    return () => clearInterval(t);
  }, []);
  const go = (d: number) => setI((x) => (x + d + messages.length) % messages.length);
  return (
    <div className="bg-ink text-white">
      <div className="mx-auto flex h-10 max-w-3xl items-center justify-between px-4">
        <button onClick={() => go(-1)} aria-label="Previous announcement" className="opacity-70 hover:opacity-100"><ChevronLeft size={16} /></button>
        <p className="text-[10px] md:text-xs uppercase tracking-[0.12em] md:tracking-[0.25em] text-center" aria-live="polite">{messages[i]}</p>
        <button onClick={() => go(1)} aria-label="Next announcement" className="opacity-70 hover:opacity-100"><ChevronRight size={16} /></button>
      </div>
    </div>
  );
}
