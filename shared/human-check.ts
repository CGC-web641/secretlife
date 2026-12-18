// Turnstile settings handed from a server page to its form. Client-safe: the site key is public by
// design (it identifies the widget) and the nonce lets the widget's script run under the page's CSP.

export interface HumanCheckConfig {
  readonly siteKey: string;
  /** The page's CSP nonce (`x-nonce` from the proxy); undefined on pages rendered without one. */
  readonly nonce: string | undefined;
}

/** The form field the widget fills in; the server reads and removes it before the strict schema. */
export const TURNSTILE_RESPONSE_FIELD = "cf-turnstile-response";
