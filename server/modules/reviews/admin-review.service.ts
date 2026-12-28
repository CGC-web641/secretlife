import "server-only";
import type { RequestContext } from "@/server/domain/request-context";
import { NotFoundError } from "@/server/lib/errors";
import { decodeCursor, encodeCursor } from "@/server/lib/pagination";
import { parseInput } from "@/server/lib/validation";
import { AdminReviewSearchInput, SetReviewHiddenInput, type AdminReviewDto, type AdminReviewPageDto } from "@/shared/schemas/reviews";
import type { ReviewProduct, ReviewProducts, ReviewRecord, ReviewStaffGuard } from "./ports";
import { purgeReviews, toReviewDto, type ReviewBaseDeps } from "./review-deps";

export interface AdminReviewDeps extends ReviewBaseDeps {
  readonly staff: ReviewStaffGuard;
  readonly products: ReviewProducts;
}

const UNKNOWN_PRODUCT = { name: "Removed product", slug: "" };

/** Admin → Reviews (ADR 0036): the owner reads every review and hides or shows one. Owner only. */
export class AdminReviewService {
  constructor(private readonly d: AdminReviewDeps) {}

  /** Newest first, by status and stars. @throws UnauthorizedError, ForbiddenError, ValidationError. */
  async search(rc: RequestContext, raw: unknown): Promise<AdminReviewPageDto> {
    await this.d.staff.requireRole(rc, "owner");
    const input = parseInput(AdminReviewSearchInput, raw ?? {});
    const rows = await this.d.reviews.search(this.d.db, {
      status: input.status ?? null, rating: input.rating ?? null, cursor: input.cursor ? decodeCursor(input.cursor) : null, limit: input.limit + 1,
    });
    const page = rows.slice(0, input.limit);
    const products = new Map((await this.d.products.findForReviews(this.d.db, page.map((r) => r.productId))).map((p) => [p.id, p]));
    const last = page.at(-1);
    return {
      items: page.map((r) => toAdminDto(r, products.get(r.productId))),
      nextCursor: rows.length > input.limit && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null,
    };
  }

  /**
   * Hides a review from the shop, or shows it again; audited.
   * @throws UnauthorizedError, ForbiddenError, ValidationError, NotFoundError.
   */
  async setHidden(rc: RequestContext, raw: unknown): Promise<void> {
    await this.d.staff.requireRole(rc, "owner");
    const input = parseInput(SetReviewHiddenInput, raw);
    const changed = await this.d.tx.run(async (tx) => {
      const row = await this.d.reviews.setStatus(tx, input.reviewId, input.hidden ? "hidden" : "visible", this.d.clock.now());
      if (!row) throw new NotFoundError("That review doesn't exist.");
      await this.d.audit.record(tx, rc, { action: input.hidden ? "review.hidden" : "review.shown", entityType: "review", entityId: input.reviewId });
      return row;
    });
    purgeReviews(this.d.cache, [changed.productId]);
  }
}

function toAdminDto(r: ReviewRecord, product: ReviewProduct | undefined): AdminReviewDto {
  return {
    ...toReviewDto(r), status: r.status, authorBanned: r.authorBanned, customerId: r.customerId,
    product: product ? { name: product.name, slug: product.slug } : UNKNOWN_PRODUCT,
  };
}
