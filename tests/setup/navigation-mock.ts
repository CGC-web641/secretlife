import { vi } from "vitest";

/** Mutable state behind the `next/navigation` mock used by the ui tests. */
export const navigation = {
  pathname: "/",
  /** The query string `useSearchParams` reads, without the "?". */
  search: "",
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
};
