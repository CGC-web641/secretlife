import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { DbOrTx } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { RequestContext } from "@/server/domain/request-context";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import { toCsv } from "@/server/lib/csv";
import { ValidationError } from "@/server/lib/errors";
import { decodeCursor, encodeCursor } from "@/server/lib/pagination";
import { addDaysToIsoDate, colomboDayStart, daysBetweenIsoDates } from "@/server/lib/time";
import { parseInput } from "@/server/lib/validation";
import {
  AUDIT_EXPORT_MAX_DAYS, AUDIT_EXPORT_MAX_ROWS, AuditExportInput, AuditListInput,
  type AuditEntryDto, type AuditExportDto, type AuditPageDto,
} from "@/shared/schemas/audit";
import type { AuditFilter, AuditReader, AuditRecord, AuditViewerGuard } from "./ports";

export interface AuditViewerDeps {
  readonly db: DbOrTx;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly audit: AuditLog;
  readonly guard: AuditViewerGuard;
  readonly reader: AuditReader;
}

type FilterInput = {
  readonly actorType?: AuditFilter["actorType"] | undefined; readonly actorId?: string | undefined; readonly action?: string | undefined;
  readonly entityType?: string | undefined; readonly entityId?: string | undefined; readonly from?: string | undefined; readonly to?: string | undefined;
};

/** Filters from the validated input; dates are Colombo days, both ends inclusive. */
function toFilter(input: FilterInput): AuditFilter {
  return {
    actorType: input.actorType ?? null, actorId: input.actorId ?? null, action: input.action ?? null,
    entityType: input.entityType ?? null, entityId: input.entityId ?? null,
    from: input.from ? colomboDayStart(input.from) : null,
    to: input.to ? colomboDayStart(addDaysToIsoDate(input.to, 1)) : null,
  };
}

const toDto = (row: AuditRecord): AuditEntryDto => ({ ...row, occurredAt: row.occurredAt.toISOString() });

const HEADER = ["occurred_at", "actor_type", "actor_id", "action", "entity_type", "entity_id", "request_id", "ip", "details"] as const;
const csvRow = (row: AuditRecord): (string | null)[] => [
  row.occurredAt.toISOString(), row.actorType, row.actorId, row.action, row.entityType, row.entityId, row.requestId, row.ip, JSON.stringify(row.details),
];

/** The owner's audit-log viewer (prompt 13). Read-only, except that every export is itself audited. */
export class AuditViewerService {
  constructor(private readonly d: AuditViewerDeps) {}

  /**
   * Owner only: one page of entries, newest first, filtered by actor, action prefix, entity and
   * Colombo date range. @throws UnauthorizedError, ForbiddenError, ValidationError (bad cursor).
   */
  async list(rc: RequestContext, raw: unknown): Promise<AuditPageDto> {
    await this.d.guard.requireRole(rc, "owner");
    const input = parseInput(AuditListInput, raw ?? {});
    const cursor = input.cursor ? decodeCursor(input.cursor) : null;
    const rows = await this.d.reader.list(this.d.db, toFilter(input), {
      cursor: cursor ? { occurredAt: cursor.createdAt, id: cursor.id } : null,
      limit: input.limit + 1,
    });
    const page = rows.slice(0, input.limit);
    const last = page.at(-1);
    return { items: page.map(toDto), nextCursor: rows.length > input.limit && last ? encodeCursor({ createdAt: last.occurredAt, id: last.id }) : null };
  }

  /**
   * Owner only: a CSV of the entries in a Colombo date range (at most 92 days and 10,000 rows),
   * with spreadsheet formula prefixes neutralised. The export is audited.
   * @throws UnauthorizedError, ForbiddenError, ValidationError.
   */
  async exportCsv(rc: RequestContext, raw: unknown): Promise<AuditExportDto> {
    await this.d.guard.requireRole(rc, "owner");
    const input = parseInput(AuditExportInput, raw);
    if (daysBetweenIsoDates(input.from, input.to) + 1 > AUDIT_EXPORT_MAX_DAYS) {
      throw new ValidationError(undefined, { to: [`Export at most ${AUDIT_EXPORT_MAX_DAYS} days at a time.`] });
    }
    const filter = toFilter(input);
    const rows = await this.d.reader.list(this.d.db, filter, { cursor: null, limit: AUDIT_EXPORT_MAX_ROWS + 1 });
    const kept = rows.slice(0, AUDIT_EXPORT_MAX_ROWS);
    const truncated = rows.length > AUDIT_EXPORT_MAX_ROWS;
    const { from, to, ...filters } = input;
    await this.d.tx.run((tx) =>
      this.d.audit.record(tx, rc, { action: "audit.exported", entityType: "audit_log", details: { from, to, rows: kept.length, truncated, filters } }),
    );
    return { fileName: `secretlife-audit-${from}-to-${to}.csv`, csv: toCsv(HEADER, kept.map(csvRow)), rows: kept.length, truncated };
  }
}
