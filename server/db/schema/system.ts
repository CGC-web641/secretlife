import "server-only";
import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

// Cross-cutting tables used by every module. Module tables live in their own schema files.

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull();

export const actorTypeEnum = pgEnum("actor_type", ["anonymous", "customer", "admin", "system", "payhere"]);

/** Append-only (enforced by trigger in migration 0001). Never updated or deleted by app code. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    actorType: actorTypeEnum("actor_type").notNull(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    requestId: text("request_id").notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    index("audit_log_entity_idx").on(t.entityType, t.entityId, t.occurredAt),
    index("audit_log_occurred_at_idx").on(t.occurredAt),
    check("audit_log_action_format", sql`${t.action} ~ '^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)+$'`),
  ],
);

export const outboxStatusEnum = pgEnum("outbox_status", ["pending", "processing", "sent", "failed", "dead"]);

/** Transactional outbox: side effects queued inside the business transaction, delivered by a job. */
export const outbox = pgTable(
  "outbox",
  {
    id: uuid("id").primaryKey(),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: outboxStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull(),
    lastError: text("last_error"),
    dedupeKey: text("dedupe_key"),
    createdAt: createdAt(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [
    index("outbox_due_idx").on(t.status, t.nextAttemptAt),
    // The owner's message log: newest first, keyset-paged on (created_at, id).
    index("outbox_created_idx").on(t.createdAt, t.id),
    uniqueIndex("outbox_dedupe_key_uq").on(t.dedupeKey),
    check("outbox_attempts_non_negative", sql`${t.attempts} >= 0`),
  ],
);

/** Fixed-window counters. `key` is a sha256 of the logical key, so no raw IPs or emails are stored. */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.key, t.windowStart] }),
    index("rate_limits_window_start_idx").on(t.windowStart),
    check("rate_limits_count_positive", sql`${t.count} > 0`),
  ],
);

/** Feature flags and business settings (bank_transfer_enabled, csp_enforce, ...). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  updatedBy: text("updated_by"),
});

/** `skipped`: another run of the same job held the lock (prompt 12). */
export const jobStatusEnum = pgEnum("job_status", ["running", "succeeded", "failed", "skipped"]);

export const jobRuns = pgTable(
  "job_runs",
  {
    id: uuid("id").primaryKey(),
    job: text("job").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    status: jobStatusEnum("status").notNull(),
    stats: jsonb("stats").$type<Record<string, unknown>>().notNull().default({}),
    error: text("error"),
  },
  (t) => [
    index("job_runs_job_started_idx").on(t.job, t.startedAt),
    // The job lock (ADR 0019): at most one running row per job, so a second run is skipped.
    uniqueIndex("job_runs_one_running_uq").on(t.job).where(sql`${t.status} = 'running'`),
  ],
);

/**
 * CSP violation reports, aggregated: one row per (directive, blocked URI, page) with a count.
 * document_uri is stored without its query string (it can carry tokens).
 */
export const cspReports = pgTable(
  "csp_reports",
  {
    id: uuid("id").primaryKey(),
    directive: text("directive").notNull(),
    blockedUri: text("blocked_uri").notNull(),
    documentUri: text("document_uri").notNull(),
    count: integer("count").notNull().default(1),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("csp_reports_dedupe_uq").on(t.directive, t.blockedUri, t.documentUri),
    check("csp_reports_count_positive", sql`${t.count} > 0`),
    check("csp_reports_document_uri_no_query", sql`strpos(${t.documentUri}, '?') = 0`),
    check("csp_reports_seen_order", sql`${t.lastSeen} >= ${t.firstSeen}`),
  ],
);

/**
 * Security event counts in 10-minute windows (prompt 17 step 5): rate-limit rejections and OTP
 * emails. Isolates add their buffered counts at most once a minute, never one row per event.
 */
export const securityCounters = pgTable(
  "security_counters",
  {
    event: text("event").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.event, t.windowStart] }),
    index("security_counters_window_idx").on(t.windowStart),
    check("security_counters_count_positive", sql`${t.count} > 0`),
  ],
);
