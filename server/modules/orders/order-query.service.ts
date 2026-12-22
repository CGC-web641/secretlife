import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { AdminRole, RequestContext } from "@/server/domain/request-context";
import { AppError } from "@/server/lib/errors";
import { colomboDate } from "@/shared/colombo-date";
import { parseInput } from "@/server/lib/validation";
import {
  ListOrdersInput,
  ORDER_STAGES,
  OrderIdInput,
  PRODUCTION_STEPS,
  type OrderCardDto,
  type OrderListDto,
  type OrderStage,
  type OrdersOverviewDto,
  type OrderTimelineEntryDto,
  type StaffBankSlipDto,
  type StaffOrderDto,
  type StaffOrderItemDto,
} from "@/shared/schemas/orders";
import { decodeOrderCursor, encodeOrderCursor } from "./domain/order-cursor";
import { parseOrderSearch } from "./domain/order-search";
import { allowedNextStages } from "./domain/order-state-machine";
import { ACTIVE_STAGES, maskContact, seesPersonalData, type ContactDetails } from "./domain/personal-data";
import { requireOrder } from "./order-transitions";
import type { OrderEventRecord, OrderMediaLinks, OrderSettingsSource, OrderStaffGuard, StaffOrderReader, StaffOrderRecord } from "./staff-ports";

const DEADLINE_LIMIT = 8;
/** Recorded by the payments module when a customer sends a slip; `data.uploadId` is the file. */
const SLIP_EVENT = "payment.slip_submitted";
/** Event data fields that carry staff-written text, in the order the timeline prefers them. */
const TEXT_FIELDS = ["text", "note", "evidenceNote", "reason"] as const;

export interface OrderQueryDeps {
  readonly db: DbOrTx;
  readonly clock: Clock;
  readonly guard: OrderStaffGuard;
  readonly orders: StaffOrderReader;
  readonly media: OrderMediaLinks;
  readonly settings: OrderSettingsSource;
}

function countsOf(map: Map<OrderStage, number>): Record<OrderStage, number> {
  return Object.fromEntries(ORDER_STAGES.map((stage) => [stage, map.get(stage) ?? 0])) as Record<OrderStage, number>;
}

function contactOf(order: StaffOrderRecord): ContactDetails {
  return { name: order.contactName, email: order.contactEmail, phone: order.phone, address: order.address, apartment: order.apartment, postalCode: order.postalCode };
}

function timelineEntry(event: OrderEventRecord): OrderTimelineEntryDto {
  const text = TEXT_FIELDS.map((field) => event.data[field]).find((value): value is string => typeof value === "string") ?? null;
  return { id: event.id, type: event.type, at: event.createdAt.toISOString(), actorType: event.actorType, text };
}

/** The slips a customer sent, newest first; one sent twice appears once, at its latest time. */
function slipsOf(events: readonly OrderEventRecord[]): { readonly uploadId: string; readonly sentAt: string }[] {
  const sent = new Map<string, string>();
  for (const event of events.toReversed()) {
    const uploadId = event.type === SLIP_EVENT ? event.data["uploadId"] : undefined;
    if (typeof uploadId === "string" && !sent.has(uploadId)) sent.set(uploadId, event.createdAt.toISOString());
  }
  return [...sent].map(([uploadId, sentAt]) => ({ uploadId, sentAt }));
}

/** The staff board, one order's full view, and the overview's pipeline (prompt 09). */
export class OrderQueryService {
  constructor(private readonly d: OrderQueryDeps) {}

  /**
   * Designer or owner: one stage's orders for the board, sorted by needed-by date (no date last),
   * with per-stage counts for the tabs. `q` searches number, name, phone (any format) and city.
   * @throws UnauthorizedError, ForbiddenError, ValidationError (bad cursor).
   */
  async list(rc: RequestContext, raw: unknown): Promise<OrderListDto> {
    const admin = await this.d.guard.requireRole(rc, "owner", "designer");
    const input = parseInput(ListOrdersInput, raw);
    const search = parseOrderSearch(input.q);
    const filter = { stage: input.stage, search, neededBefore: input.neededBefore ?? null, cursor: input.cursor ? decodeOrderCursor(input.cursor) : null, limit: input.limit };
    const [rows, counts] = await Promise.all([this.d.orders.list(this.d.db, filter), this.d.orders.countByStage(this.d.db, filter)]);
    const page = rows.slice(0, input.limit);
    const last = page.at(-1);
    const nextCursor = rows.length > input.limit && last ? encodeOrderCursor(last) : null;
    return { items: page.map((row) => this.card(row, admin.role)), nextCursor, counts: countsOf(counts), today: colomboDate(this.d.clock.now()) };
  }

  /**
   * Designer or owner: everything about one order, with 10-minute thumbnail links, the timeline
   * and the stages this person may move it to. Designers get masked personal data outside the
   * studio stages (see `seesPersonalData`).
   * @throws UnauthorizedError, ForbiddenError, ValidationError, NotFoundError.
   */
  async get(rc: RequestContext, raw: unknown): Promise<StaffOrderDto> {
    const admin = await this.d.guard.requireRole(rc, "owner", "designer");
    const order = await requireOrder(this.d.db, this.d.orders, parseInput(OrderIdInput, raw).orderId);
    const [items, addOns, checks, shipment, events, couriers] = await Promise.all([
      this.d.orders.items(this.d.db, order.id), this.d.orders.addOns(this.d.db, order.id), this.d.orders.productionChecks(this.d.db, order.id),
      this.d.orders.shipment(this.d.db, order.id), this.d.orders.events(this.d.db, order.id), this.d.settings.couriers(this.d.db),
    ]);
    const card = this.card(order, admin.role);
    const contact = card.personalDataMasked ? maskContact(contactOf(order)) : contactOf(order);
    const done = new Map(checks.map((check) => [check.step, check.doneAt]));
    return {
      ...card,
      customer: { name: contact.name, email: contact.email, phone: contact.phone },
      shipping: { address: contact.address, apartment: contact.apartment, city: order.city, district: order.district, postalCode: contact.postalCode },
      items: await this.withThumbnails(rc, order.number, items),
      bankSlips: order.paymentMethod === "bank" && !card.personalDataMasked ? await this.bankSlips(rc, events) : null,
      addOns, giftMessage: order.giftMessage, proofChannel: order.proofChannel,
      payment: { subtotalCents: order.subtotalCents, addonsCents: order.addonsCents, shippingCents: order.shippingCents, discountCents: order.discountCents, totalCents: order.totalCents },
      productionChecks: PRODUCTION_STEPS.map((step) => ({ step, done: done.has(step), doneAt: done.get(step)?.toISOString() ?? null })),
      shipment: shipment ? { ...shipment, shippedAt: shipment.shippedAt.toISOString() } : null,
      cancelledReason: order.cancelledReason, timeline: events.map(timelineEntry), couriers,
    };
  }

  /**
   * Designer or owner: orders per stage and the next occasion deadlines (overview page).
   * @throws UnauthorizedError, ForbiddenError.
   */
  async overview(rc: RequestContext): Promise<OrdersOverviewDto> {
    const admin = await this.d.guard.requireRole(rc, "owner", "designer");
    const [counts, due] = await Promise.all([
      this.d.orders.countByStage(this.d.db, { search: null, neededBefore: null }),
      this.d.orders.deadlines(this.d.db, ACTIVE_STAGES, DEADLINE_LIMIT),
    ]);
    const deadlines = due.flatMap((row) => {
      const card = this.card(row, admin.role);
      return row.neededBy ? [{ id: row.id, number: row.number, customerName: card.customerName, occasion: row.occasion, stage: row.stage, neededBy: row.neededBy }] : [];
    });
    return { counts: countsOf(counts), deadlines, today: colomboDate(this.d.clock.now()) };
  }

  private card(row: StaffOrderRecord, role: AdminRole): OrderCardDto {
    const masked = !seesPersonalData(role, row, this.d.clock.now());
    return {
      id: row.id, number: row.number, stage: row.stage, createdAt: row.createdAt.toISOString(), neededBy: row.neededBy, occasion: row.occasion,
      paymentMethod: row.paymentMethod, paymentStatus: row.paymentStatus, totalCents: row.totalCents,
      customerName: masked ? maskContact(contactOf(row)).name : row.contactName, city: row.city,
      itemCount: row.itemCount, photoCount: row.photoCount, needsReview: row.needsReview, personalDataMasked: masked,
      allowedNextStages: allowedNextStages(row, role),
    };
  }

  private async withThumbnails(rc: RequestContext, number: string, items: Awaited<ReturnType<StaffOrderReader["items"]>>): Promise<StaffOrderItemDto[]> {
    return Promise.all(items.map(async ({ photos, ...item }, index) => ({
      ...item,
      photos: await Promise.all(photos.map(async (photo) => ({
        uploadId: photo.uploadId, slot: photo.slot, thumbUrl: await this.thumbnail(rc, photo.uploadId),
        // Customer photos are always re-encoded to JPEG (uploads module).
        fileName: `${number}_item${index + 1}_photo${photo.slot}.jpg`,
      }))),
    })));
  }

  private bankSlips(rc: RequestContext, events: readonly OrderEventRecord[]): Promise<StaffBankSlipDto[]> {
    return Promise.all(slipsOf(events).map(async (slip) => ({ ...slip, thumbUrl: await this.thumbnail(rc, slip.uploadId) })));
  }

  /** A signed thumbnail link, or null when the file is gone (retention) or has no thumbnail. */
  private async thumbnail(rc: RequestContext, uploadId: string): Promise<string | null> {
    try {
      return (await this.d.media.getDownloadUrl(rc, { uploadId, variant: "thumb" })).url;
    } catch (error) {
      if (error instanceof AppError && error.code === "NOT_FOUND") return null;
      throw error;
    }
  }
}
