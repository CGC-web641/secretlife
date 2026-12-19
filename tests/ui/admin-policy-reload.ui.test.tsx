import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminPolicyReload } from "@/components/layout/AdminPolicyReload";
import { navigation } from "@/tests/setup/navigation-mock";

/** Pretends the browser loaded this document from `path`, then the app moved to `current`. */
function arrange(path: string | null, current: string) {
  const entries = path === null ? [] : [{ name: `https://www.secretlife.lk${path}` } as PerformanceEntry];
  performance.getEntriesByType = vi.fn(() => entries);
  navigation.pathname = current;
  const reload = vi.fn();
  return { reload, view: render(<AdminPolicyReload reload={reload} />) };
}

const original = performance.getEntriesByType;
afterEach(() => {
  performance.getEntriesByType = original;
});

describe("AdminPolicyReload", () => {
  it.each([
    ["signing in (uploads need R2)", "/admin/login?next=1", "/admin/2fa"],
    ["opening the panel from the sign-in page", "/admin/login", "/admin/products"],
    ["signing out (the form needs Turnstile)", "/admin/products", "/admin/login"],
  ])("loads the page again after %s", (_name, loaded, current) => {
    expect(arrange(loaded, current).reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["pages in the panel", "/admin", "/admin/products"],
    ["sign-in pages", "/admin/login", "/admin/forgot-password"],
    ["the page the browser just loaded, so it can't loop", "/admin/products", "/admin/products"],
  ])("does nothing between %s", (_name, loaded, current) => {
    expect(arrange(loaded, current).reload).not.toHaveBeenCalled();
  });

  it("notices a navigation that happens after it mounted", () => {
    const { reload, view } = arrange("/admin/login", "/admin/login");
    expect(reload).not.toHaveBeenCalled();
    navigation.pathname = "/admin/2fa";
    view.rerender(<AdminPolicyReload reload={reload} />);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the browser doesn't report how the page loaded", () => {
    expect(arrange(null, "/admin/products").reload).not.toHaveBeenCalled();
  });
});
