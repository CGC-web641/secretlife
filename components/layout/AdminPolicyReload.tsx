"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { isHumanCheckPath } from "@/shared/human-check-paths";

/** The path this document was loaded from. In-app navigation changes the URL but not this entry. */
function loadedPath(): string | null {
  const [entry] = performance.getEntriesByType("navigation");
  return entry && URL.canParse(entry.name) ? new URL(entry.name).pathname : null;
}

const reloadPage = (): void => window.location.reload();

/**
 * Browsers keep a document's Content Security Policy for its whole life, and in-app navigation
 * doesn't load a new one. Signing in would leave the panel on the sign-in page's policy (no R2, so
 * no uploads), and signing out would leave the sign-in page without Turnstile. This loads the page
 * once when staff cross between the two (ADR 0022). It can't loop: after the reload, the document's
 * own path is the current one.
 */
export function AdminPolicyReload({ reload = reloadPage }: { readonly reload?: () => void }) {
  const pathname = usePathname();
  useEffect(() => {
    const loaded = loadedPath();
    if (loaded !== null && isHumanCheckPath(loaded) !== isHumanCheckPath(pathname)) reload();
  }, [pathname, reload]);
  return null;
}
