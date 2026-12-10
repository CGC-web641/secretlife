import "server-only";

/**
 * Bot check for public forms such as registration (Cloudflare Turnstile when it is enabled).
 * `enabled` false means the forms don't render a widget and every request passes.
 */
export interface HumanVerifier {
  readonly enabled: boolean;
  /** True when `token` (from the widget) is valid for this client. */
  verify(token: string | undefined, ip: string | undefined): Promise<boolean>;
}

/**
 * Turnstile off: the default until the client provides keys.
 * TODO(client): Turnstile site and secret keys; then add the Turnstile adapter, the widget and
 * the CSP entries for challenges.cloudflare.com.
 */
export class DisabledHumanVerifier implements HumanVerifier {
  readonly enabled = false;

  async verify(): Promise<boolean> {
    return true;
  }
}

/** Test double: enabled, and accepts only the token it was given. */
export class FakeHumanVerifier implements HumanVerifier {
  readonly enabled = true;

  constructor(private readonly validToken = "human-ok") {}

  async verify(token: string | undefined): Promise<boolean> {
    return token === this.validToken;
  }
}
