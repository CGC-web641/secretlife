"use client";
import Script from "next/script";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { TURNSTILE_RESPONSE_FIELD, type HumanCheckConfig } from "@/shared/human-check";

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render(container: HTMLElement, options: Readonly<Record<string, unknown>>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

const turnstileApi = (): TurnstileApi | undefined => (window as Window & { turnstile?: TurnstileApi }).turnstile;

type TurnstileWidgetProps = {
  readonly config: HumanCheckConfig | null | undefined;
  readonly resetKey?: unknown;
  /** The form now holds a fresh token. Called again after every reset. */
  readonly onVerified?: () => void;
  /** The script or the check didn't work, for example because the page's policy blocked it. */
  readonly onFailed?: () => void;
};

/**
 * Cloudflare Turnstile inside a form (security guide §10.3). Renders nothing when Turnstile isn't
 * configured (local development). The widget adds a hidden `cf-turnstile-response` field to the
 * form; the server verifies it before any database work. Tokens are single-use, so the widget is
 * reset whenever `resetKey` changes (pass the form's action state).
 */
export function TurnstileWidget({ config, resetKey, onVerified, onFailed }: TurnstileWidgetProps) {
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const verified = useEffectEvent(() => onVerified?.());
  const failed = useEffectEvent(() => onFailed?.());

  useEffect(() => {
    const api = turnstileApi();
    if (!config || !loaded || !box.current || !api) return;
    const id = api.render(box.current, {
      sitekey: config.siteKey, "response-field-name": TURNSTILE_RESPONSE_FIELD, size: "flexible",
      callback: () => verified(), "error-callback": () => failed(),
    });
    widgetId.current = id;
    return () => {
      api.remove(id);
      widgetId.current = null;
    };
  }, [config, loaded]);

  useEffect(() => {
    if (resetKey && widgetId.current) turnstileApi()?.reset(widgetId.current);
  }, [resetKey]);

  if (!config) return null;
  return (
    <>
      <Script src={SCRIPT_URL} strategy="afterInteractive" nonce={config.nonce} onReady={() => setLoaded(true)} onError={() => onFailed?.()} />
      <div ref={box} className="min-h-[65px]" data-testid="turnstile" />
    </>
  );
}
