import "server-only";
import { and, eq } from "drizzle-orm";
import type { Tx } from "@/server/db/client";
import { slugRedirects } from "@/server/db/schema";
import type { SlugEntity, SlugRedirectRepository } from "../ports";

export class DrizzleSlugRedirectRepository implements SlugRedirectRepository {
  async deleteFrom(tx: Tx, entity: SlugEntity, slug: string): Promise<void> {
    await tx.delete(slugRedirects).where(and(eq(slugRedirects.entity, entity), eq(slugRedirects.oldSlug, slug)));
  }

  async retarget(tx: Tx, entity: SlugEntity, from: string, to: string): Promise<void> {
    await tx.update(slugRedirects).set({ newSlug: to }).where(and(eq(slugRedirects.entity, entity), eq(slugRedirects.newSlug, from)));
  }

  async upsert(tx: Tx, r: { readonly id: string; readonly entity: SlugEntity; readonly oldSlug: string; readonly newSlug: string; readonly now: Date }): Promise<void> {
    await tx.insert(slugRedirects)
      .values({ id: r.id, entity: r.entity, oldSlug: r.oldSlug, newSlug: r.newSlug, createdAt: r.now })
      .onConflictDoUpdate({ target: [slugRedirects.entity, slugRedirects.oldSlug], set: { newSlug: r.newSlug } });
  }
}
