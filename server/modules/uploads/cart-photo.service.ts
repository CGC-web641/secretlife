import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { HOUR_MS } from "@/server/lib/time";
import { parseInput } from "@/server/lib/validation";
import { CartPhotosInput, type CartPhotosDto } from "@/shared/schemas/uploads";
import { CART_PHOTO_TTL_MS } from "./domain/upload-policy";
import type { CartSession, UploadRepository } from "./ports";

export interface CartPhotoDeps {
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly uploads: UploadRepository;
}

/** Time to undo a removal, and to let an order that is being placed right now finish. */
const DISCARD_GRACE_MS = HOUR_MS;

/** How long photos that aren't part of an order are kept: they follow the visitor's cart (ADR 0027). */
export class CartPhotoService {
  constructor(private readonly d: CartPhotoDeps) {}

  /**
   * The visitor's cart changed: photos still in it stay for the cart's lifetime from now, photos
   * taken out of it are due in an hour (the nightly job deletes them). Public, but only the photos
   * of the cart in the signed cookie change; other ids, and photos already on an order, are ignored.
   * @throws ValidationError when the input isn't two lists of upload ids.
   */
  async update(rc: RequestContext, raw: unknown, cart: CartSession): Promise<CartPhotosDto> {
    const input = parseInput(CartPhotosInput, raw);
    const cartId = cart.id;
    if (cartId === null) return { kept: 0, discarded: 0 };
    const now = this.d.clock.now();
    const keep = new Set(input.keep);
    const discard = input.discard.filter((id) => !keep.has(id));
    return this.d.tx.run(async (tx) => {
      const kept = await this.d.uploads.rescheduleCartPhotos(tx, cartId, [...keep], { now, after: new Date(now.getTime() + CART_PHOTO_TTL_MS) });
      const discarded = await this.d.uploads.rescheduleCartPhotos(tx, cartId, discard, { now, after: new Date(now.getTime() + DISCARD_GRACE_MS) });
      if (discarded > 0) await this.d.audit.record(tx, rc, { action: "media.cart_discarded", entityType: "upload_owner", entityId: cartId, details: { uploads: discarded } });
      return { kept, discarded };
    });
  }
}
