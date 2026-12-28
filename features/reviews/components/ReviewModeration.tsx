"use client";
import { useState } from "react";
import type { ActionResult } from "@/shared/action-result";
import type { ReviewStatus, SetReviewHiddenInput } from "@/shared/schemas/reviews";

/** Admin → Reviews: hide a review from the shop, or show it again. */
export function ReviewModeration({ reviewId, status, setHidden }: {
  readonly reviewId: string;
  readonly status: ReviewStatus;
  readonly setHidden: (input: SetReviewHiddenInput) => Promise<ActionResult<null>>;
}) {
  const [current, setCurrent] = useState(status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = async (): Promise<void> => {
    setBusy(true);
    const hidden = current === "visible";
    const result = await setHidden({ reviewId, hidden });
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    setError(null);
    setCurrent(hidden ? "hidden" : "visible");
  };
  return (
    <div className="flex flex-col items-start gap-1">
      <button type="button" className="abtn-light" disabled={busy} onClick={() => void toggle()}>{current === "visible" ? "Hide" : "Show again"}</button>
      <span role={error ? "alert" : "status"} className="text-xs text-red-700">{error}</span>
    </div>
  );
}
