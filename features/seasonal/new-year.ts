// New Year 2027 on the storefront: a one-time greeting with fireworks (ADR 0039).
// It switches itself off after 7 January, Sri Lanka time; the code can be removed after that.

/** 1 January 2027, 00:00 in Sri Lanka. */
export const NEW_YEAR_STARTS = "2027-01-01T00:00:00+05:30";
/** The end of 7 January 2027 in Sri Lanka: the greeting stays up for the first week of the year. */
export const NEW_YEAR_ENDS = "2027-01-08T00:00:00+05:30";

/** This browser has seen the greeting (it shows once per visitor). */
export const NEW_YEAR_SEEN_FLAG = "sl-new-year-2027";
