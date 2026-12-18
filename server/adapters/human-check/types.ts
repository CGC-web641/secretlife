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
 * Turnstile off: local development and tests without TURNSTILE_* keys. Staging and production
 * always use CloudflareTurnstile (the env validation requires the keys there).
 */
export class DisabledHumanVerifier implements HumanVerifier {
  readonly enabled = false;

  async verify(): Promise<boolean> {
    return true;
  }
}

/** Test double: enabled, and accepts only the token it was given (`test-pass` by default). */
export class FakeHumanVerifier implements HumanVerifier {
  readonly enabled = true;
  readonly calls: { readonly token: string | undefined; readonly ip: string | undefined }[] = [];

  constructor(private readonly validToken = "test-pass") {}

  async verify(token: string | undefined, ip?: string): Promise<boolean> {
    this.calls.push({ token, ip });
    return token === this.validToken;
  }
}
