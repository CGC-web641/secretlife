import "server-only";
import type { JobName } from "@/shared/schemas/jobs";

// When each job runs (prompt 12). Cloudflare cron triggers are UTC; Colombo is UTC+05:30 all year.
// wrangler.jsonc `triggers.crons` must list exactly the distinct `cron` values below (a unit test
// checks it). Write weekdays as names: Cloudflare counts 1 = Sunday and rejects 0.

export interface JobSchedule {
  readonly job: JobName;
  readonly cron: string;
  /** For the owner: the schedule in Colombo time. */
  readonly colombo: string;
  readonly description: string;
}

export const JOB_SCHEDULES: readonly JobSchedule[] = [
  { job: "outbox", cron: "*/5 * * * *", colombo: "Every 5 minutes", description: "Sends queued emails." },
  { job: "security-alerts", cron: "*/5 * * * *", colombo: "Every 5 minutes", description: "Emails the owner when rate-limited requests or emailed codes spike (a bot flood)." },
  { job: "campaign-emails", cron: "*/5 * * * *", colombo: "Every 5 minutes", description: "Sends your special-offer and new-arrival emails, up to the daily limit." },
  { job: "expire-orders", cron: "0 * * * *", colombo: "Every hour at half past", description: "Expires unpaid card orders after 24 hours and bank orders after 72 hours." },
  { job: "reconcile-payments", cron: "30 20 * * *", colombo: "Daily at 02:00", description: "Checks unconfirmed card payments with PayHere and applies what it recorded." },
  { job: "retention", cron: "0 21 * * *", colombo: "Daily at 02:30", description: "Deletes expired photos and uploads, anonymises old addresses and clears old logs." },
  { job: "deadline-alerts", cron: "0 3 * * *", colombo: "Daily at 08:30", description: "Emails the studio a list of orders close to their occasion date." },
  { job: "proof-reminders", cron: "0 4 * * *", colombo: "Daily at 09:30", description: "Reminds customers about proofs waiting more than 48 hours (twice at most)." },
  { job: "review-requests", cron: "0 5 * * *", colombo: "Daily at 10:30", description: "Asks for a Google review 5 days after shipping, when a review link is set." },
  { job: "settlement-check", cron: "0 22 * * SUN", colombo: "Mondays at 03:30", description: "Emails the owner last week's card payments to compare with PayHere." },
];

/** The jobs a cron trigger runs, in schedule order. Unknown crons run nothing. */
export function jobsForCron(cron: string): readonly JobName[] {
  return JOB_SCHEDULES.filter((s) => s.cron === cron).map((s) => s.job);
}

/** The distinct cron expressions, for `wrangler.jsonc`. */
export function distinctCrons(): readonly string[] {
  return [...new Set(JOB_SCHEDULES.map((s) => s.cron))];
}
