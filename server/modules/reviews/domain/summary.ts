import "server-only";
import type { ProductReviewsDto } from "@/shared/schemas/reviews";

/** Count, one-decimal average and the 5→1 distribution from per-rating counts. */
export function summarise(counts: ReadonlyMap<number, number>): Pick<ProductReviewsDto, "count" | "average" | "distribution"> {
  const at = (r: number): number => counts.get(r) ?? 0;
  const distribution = [at(5), at(4), at(3), at(2), at(1)] as const;
  const count = distribution.reduce((a, b) => a + b, 0);
  const total = [1, 2, 3, 4, 5].reduce((sum, r) => sum + r * at(r), 0);
  return { count, average: count === 0 ? null : Math.round((total / count) * 10) / 10, distribution };
}
