"use client";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { TURNSTILE_RESPONSE_FIELD, type HumanCheckConfig } from "@/shared/human-check";

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render(container: HTMLElement, options: Readonly<Record<string, unknown>>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

const turnstileApi = (): TurnstileApi | undefined => (window as Window & { turnstile?: TurnstileApi }).turnstile;

/**
 * Cloudflare Turnstile inside a form (security guide §10.3). Renders nothing when Turnstile isn't
 * configured (local development). The widget adds a hidden `cf-turnstile-response` field to the
 * form; the server verifies it before any database work. Tokens are single-use, so the widget is
 * reset whenever `resetKey` changes (pass the form's action state).
 */
export function TurnstileWidget({ config, resetKey }: { readonly config: HumanCheckConfig | null | undefined; readonly resetKey?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const api = turnstileApi();
    if (!config || !loaded || !box.current || !api) return;
    const id = api.render(box.current, { sitekey: config.siteKey, "response-field-name": TURNSTILE_RESPONSE_FIELD, size: "flexible" });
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
      <Script src={SCRIPT_URL} strategy="afterInteractive" nonce={config.nonce} onReady={() => setLoaded(true)} />
      <div ref={box} className="min-h-[65px]" data-testid="turnstile" />
    </>
  );
}
