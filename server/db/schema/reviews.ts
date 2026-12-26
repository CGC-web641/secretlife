import "server-only";
import { sql } from "drizzle-orm";
import { boolean, check, index, pgEnum, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, lengthBetween, updatedAt } from "./columns";
import { customers } from "./customers";
import { products } from "./catalog";

// Product reviews (ADR 0036): one star rating (and an optional comment) per customer per product.
// Shown at once; the owner can hide one. A banned author's reviews are hidden with `author_banned`.

export const reviewStatusEnum = pgEnum("review_status", ["visible", "hidden"]);

export const productReviews = pgTable(
  "product_reviews",
  {
    id: id(),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    rating: smallint("rating").notNull(),
    comment: text("comment"),
    /** The name shown on the review ("Nethmi P."), taken from the account when it is written. */
    authorName: text("author_name").notNull(),
    /** The author had a paid order with this product when the review was written. */
    verifiedBuyer: boolean("verified_buyer").notNull(),
    /** Set by the owner (Admin → Reviews). */
    status: reviewStatusEnum("status").notNull(),
    /** The author's account is banned: hidden from the shop while it lasts. */
    authorBanned: boolean("author_banned").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("product_reviews_product_customer_uq").on(t.productId, t.customerId),
    index("product_reviews_public_idx").on(t.productId, t.updatedAt).where(sql`${t.status} = 'visible' and not ${t.authorBanned}`),
    index("product_reviews_admin_idx").on(t.createdAt, t.id),
    index("product_reviews_customer_idx").on(t.customerId),
    check("product_reviews_rating_range", sql`${t.rating} between 1 and 5`),
    check("product_reviews_comment_length", sql`${t.comment} is null or ${lengthBetween(t.comment, 1, 1000)}`),
    check("product_reviews_author_name_length", lengthBetween(t.authorName, 1, 80)),
  ],
);
