import type { ActionResult } from "@/shared/action-result";
import type {
  CancelOrderInput,
  CancelResultDto,
  ExportOrdersInput,
  InternalNoteInput,
  ListOrdersInput,
  OrderIdInput,
  OrderListDto,
  OrdersExportDto,
  OrderTimelineEntryDto,
  PhotoDownloadDto,
  ProductionCheckInput,
  ProductionStep,
  RecordApprovalInput,
  RecordChangesInput,
  ShipInput,
  StaffOrderDto,
  StageChangeDto,
} from "@/shared/schemas/orders";
import type { DownloadUrlDto, DownloadUrlInput } from "@/shared/schemas/uploads";

/**
 * The server actions the orders board calls (app/admin/(panel)/orders/actions.ts). The server
 * authorizes every one; the board only hides buttons the person can't use.
 */
export interface OrderActionSet {
  list(input: ListOrdersInput): Promise<ActionResult<OrderListDto>>;
  get(input: OrderIdInput): Promise<ActionResult<StaffOrderDto>>;
  startDesign(input: OrderIdInput): Promise<ActionResult<StageChangeDto>>;
  recordChanges(input: RecordChangesInput): Promise<ActionResult<StageChangeDto>>;
  recordApproval(input: RecordApprovalInput): Promise<ActionResult<StageChangeDto>>;
  toggleCheck(input: ProductionCheckInput): Promise<ActionResult<{ readonly orderId: string; readonly step: ProductionStep; readonly done: boolean }>>;
  markReady(input: OrderIdInput): Promise<ActionResult<StageChangeDto>>;
  ship(input: ShipInput): Promise<ActionResult<StageChangeDto>>;
  cancel(input: CancelOrderInput): Promise<ActionResult<CancelResultDto>>;
  addNote(input: InternalNoteInput): Promise<ActionResult<OrderTimelineEntryDto>>;
  photos(input: OrderIdInput): Promise<ActionResult<PhotoDownloadDto>>;
  mediaUrl(input: DownloadUrlInput): Promise<ActionResult<DownloadUrlDto>>;
  exportCsv(input: ExportOrdersInput): Promise<ActionResult<OrdersExportDto>>;
}

/** The board's message when someone else moved the order first (409). */
export const CONFLICT_TEXT = "This order was updated by someone else. Refresh to see its current state.";

/** Starts a browser download for each file, a moment apart so browsers don't drop any. */
export function downloadFiles(files: readonly { readonly url: string; readonly fileName: string }[]): void {
  files.forEach(({ url, fileName }, index) => {
    window.setTimeout(() => {
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
    }, index * 250);
  });
}

/** Whole days from `today` to `isoDate` (both YYYY-MM-DD). */
export function daysBetween(today: string, isoDate: string): number {
  return Math.round((Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}
