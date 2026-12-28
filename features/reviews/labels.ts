/** Words for each star count: the picker shows them, so a rating says something without typing. */
export const RATING_WORDS = ["Poor", "Fair", "Good", "Very good", "Excellent"] as const;

export const starsLabel = (n: number): string => `${n} star${n === 1 ? "" : "s"}`;

const DATE = new Intl.DateTimeFormat("en-LK", { timeZone: "Asia/Colombo", dateStyle: "medium" });
export const reviewDate = (iso: string): string => DATE.format(new Date(iso));
