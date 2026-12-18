// Display formatting for the mock UI data, which is in whole rupees.
// When features read real prices (integer cents) from the server, switch them to formatLkr in shared/format.ts and delete formatRs.

/** Non-breaking space keeps "Rs" on the same line as the amount. */
export const formatRs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const daysUntil = (iso?: string, from = "2026-12-06") => (iso ? Math.round((new Date(iso).getTime() - new Date(from).getTime()) / 86400000) : undefined);

const dateTime = new Intl.DateTimeFormat("en-LK", { timeZone: "Asia/Colombo", dateStyle: "medium", timeStyle: "short" });
/** An ISO instant shown in Sri Lanka time, e.g. "10 Dec 2026, 2:30 pm". */
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
