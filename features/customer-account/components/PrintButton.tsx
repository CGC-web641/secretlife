"use client";
import { Printer } from "lucide-react";

/** Opens the browser's print dialog (customers pick "Save as PDF" there). Hidden on paper. */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn-outline inline-flex min-h-10 items-center gap-2 print:hidden">
      <Printer size={16} aria-hidden /> Print or save as PDF
    </button>
  );
}
