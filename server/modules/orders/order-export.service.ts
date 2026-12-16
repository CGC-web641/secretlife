import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { AppError } from "@/server/lib/errors";
import { parseInput } from "@/server/lib/validation";
import { addDays } from "@/shared/colombo-date";
import { ExportOrdersInput, OrderIdInput, type OrdersExportDto, type PhotoDownloadDto } from "@/shared/schemas/orders";
import { toCsv } from "@/server/lib/csv";
import { requireOrder } from "./order-transitions";
import type { OrderMediaLinks, OrderStaffGuard, StaffOrderReader, StaffOrderRecord } from "./staff-ports";

/** Order-level columns only: no photo links, no personalisation text. */
const HEADER = [
  "number", "placed_at", "stage", "payment_method", "payment_status", "subtotal_lkr", "addons_lkr", "shipping_lkr", "discount_lkr", "total_lkr",
  "customer_name", "email", "phone", "city", "district", "occasion", "needed_by", "items", "shipped_at",
] as const;

/** Midnight at the start of a Colombo calendar day, as an instant. */
const colomboMidnight = (isoDate: string): Date => new Date(`${isoDate}T00:00:00+05:30`);
const rupees = (cents: number): string => (cents / 100).toFixed(2);

function csvRow(o: StaffOrderRecord): (string | number | null)[] {
  return [
    o.number, o.createdAt.toISOString(), o.stage, o.paymentMethod, o.paymentStatus, rupees(o.subtotalCents), rupees(o.addonsCents),
    rupees(o.shippingCents), rupees(o.discountCents), rupees(o.totalCents), o.contactName, o.contactEmail, o.phone, o.city, o.district,
    o.occasion, o.neededBy, o.itemCount, o.shippedAt?.toISOString() ?? null,
  ];
}

export interface OrderExportDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly audit: AuditLog;
  readonly guard: OrderStaffGuard;
  readonly orders: StaffOrderReader;
  readonly media: OrderMediaLinks;
}

/** Owner exports and photo downloads for the studio (prompt 09). */
export class OrderExportService {
  constructor(private readonly d: OrderExportDeps) {}

  /**
   * Owner: orders placed between two Colombo dates (inclusive) as CSV. Cells that start with a
   * formula character get a `'` prefix. Audited `orders.exported`.
   * @throws UnauthorizedError, ForbiddenError (designer), ValidationError.
   */
  async exportCsv(rc: RequestContext, raw: unknown): Promise<OrdersExportDto> {
    await this.d.guard.requireRole(rc, "owner");
    const { from, to } = parseInput(ExportOrdersInput, raw);
    const rows = await this.d.orders.createdBetween(this.d.db, colomboMidnight(from), colomboMidnight(addDays(to, 1)));
    await this.d.tx.run((tx) => this.d.audit.record(tx, rc, { action: "orders.exported", entityType: "order", details: { from, to, rows: rows.length } }));
    return { fileName: `secretlife-orders-${from}-to-${to}.csv`, csv: toCsv(HEADER, rows.map(csvRow)), rows: rows.length };
  }

  /**
   * Designer or owner: 10-minute links to every customer photo of an order, in item and slot
   * order, named `SL2052_item1_photo1.jpg`. The browser downloads them one by one (no zip is built
   * on the server: Workers memory). Each link is audited by uploads; the batch is audited
   * `orders.photos_downloaded`. Files already deleted (retention) are left out.
   * @throws UnauthorizedError, ForbiddenError, ValidationError, NotFoundError.
   */
  async photoZip(rc: RequestContext, raw: unknown): Promise<PhotoDownloadDto> {
    await this.d.guard.requireRole(rc, "owner", "designer");
    const order = await requireOrder(this.d.db, this.d.orders, parseInput(OrderIdInput, raw).orderId);
    const items = await this.d.orders.items(this.d.db, order.id);
    const wanted = items.flatMap((item, index) => item.photos.map((photo) => ({ uploadId: photo.uploadId, fileName: `${order.number}_item${index + 1}_photo${photo.slot}.jpg` })));
    const files: { readonly url: string; readonly fileName: string }[] = [];
    for (const file of wanted) {
      const url = await this.link(rc, file.uploadId);
      if (url) files.push({ url, fileName: file.fileName });
    }
    await this.d.tx.run((tx) => this.d.audit.record(tx, rc, { action: "orders.photos_downloaded", entityType: "order", entityId: order.id, details: { number: order.number, files: files.length } }));
    return { files };
  }

  private async link(rc: RequestContext, uploadId: string): Promise<string | null> {
    try {
      return (await this.d.media.getDownloadUrl(rc, { uploadId, variant: "original" })).url;
    } catch (error) {
      if (error instanceof AppError && error.code === "NOT_FOUND") return null;
      throw error;
    }
  }
}
