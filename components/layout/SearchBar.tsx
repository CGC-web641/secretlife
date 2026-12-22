"use client";
import Form from "next/form";
import { useEffect, useRef } from "react";
import { Search, X } from "lucide-react";

/** The header's search panel: a product name goes to /search. Esc or the cross closes it. */
export function SearchBar({ id, onClose }: { id: string; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  return (
    <div id={id} role="search" aria-label="Products" className="absolute inset-x-0 top-full border-y border-line bg-paper shadow-sm" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <Form action="/search" onSubmit={onClose} className="mx-auto flex max-w-3xl items-center gap-1 px-4 py-4 md:py-6">
        <label htmlFor={`${id}-q`} className="sr-only">Search products by name</label>
        <input ref={input} id={`${id}-q`} name="q" type="search" maxLength={80} autoComplete="off" enterKeyHint="search" placeholder="Search products by name"
          className="min-w-0 flex-1 border-b border-ink bg-transparent py-3 text-base outline-none placeholder:text-stone focus-visible:border-burgundy" />
        <button type="submit" aria-label="Search" className="grid h-11 w-11 shrink-0 place-items-center hover:text-burgundy"><Search size={20} strokeWidth={1.4} aria-hidden /></button>
        <button type="button" onClick={onClose} aria-label="Close search" className="grid h-11 w-11 shrink-0 place-items-center hover:text-burgundy"><X size={20} strokeWidth={1.4} aria-hidden /></button>
      </Form>
    </div>
  );
}
