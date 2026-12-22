// Versioned legal wording (Electronic Transactions Act and PDPA records). Client-safe.
// An account stores the versions accepted at sign-up; every order stores the version and the
// exact checkbox text accepted at checkout; every consent row stores its wording and version.
// Never edit a published version's text: add a new version and point CURRENT_* at it.
//
// TODO(client): the wording below is a placeholder. The owner and their lawyer must approve
// the final Terms of Sale, Privacy Policy and consent texts before launch.

export interface LegalText {
  readonly version: string;
  readonly text: string;
}

export const TERMS_VERSIONS = {
  "2026-12-01": "I agree to the Terms of Sale and the Privacy Policy.",
} as const satisfies Record<string, string>;

export const PRIVACY_VERSIONS = ["2026-12-01", "2026-12-19"] as const;

export const MARKETING_CONSENT_VERSIONS = {
  "2026-12-01": "Send me offers and occasion reminders by email. I can unsubscribe at any time.",
} as const satisfies Record<string, string>;

/** Shown under the footer's newsletter field. Pressing Subscribe, then the link in the email, agrees to it. */
export const NEWSLETTER_CONSENT_VERSIONS = {
  "2026-12-20": "Get our special offers and new arrivals by email. You can unsubscribe at any time.",
} as const satisfies Record<string, string>;

export const CURRENT_TERMS: LegalText = { version: "2026-12-01", text: TERMS_VERSIONS["2026-12-01"] };
export const CURRENT_PRIVACY_VERSION = PRIVACY_VERSIONS[1];
export const CURRENT_NEWSLETTER_CONSENT: LegalText = { version: "2026-12-20", text: NEWSLETTER_CONSENT_VERSIONS["2026-12-20"] };
export const CURRENT_MARKETING_CONSENT: LegalText = {
  version: "2026-12-01",
  text: MARKETING_CONSENT_VERSIONS["2026-12-01"],
};
