import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { navigation } from "./navigation-mock";

// Outside Next there is no app router: tests drive the pathname and spy on navigation.
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => navigation.router,
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

// How long findBy*/waitFor wait for the expected screen before failing (default 1 s). Under the
// full `npm run check` the PGlite suites share the CPU and a form action's transition can take
// longer than a second. This changes only the wait, never what a test asserts.
configure({ asyncUtilTimeout: 5_000 });

let blobId = 0;

beforeEach(() => {
  // The saved cart and checkout details must not leak from one test to the next.
  localStorage.clear();
  sessionStorage.clear();
  navigation.pathname = "/";
  navigation.search = "";
  Object.values(navigation.router).forEach((fn) => fn.mockReset());
  // jsdom implements none of these.
  URL.createObjectURL = vi.fn(() => `blob:test/${++blobId}`);
  URL.revokeObjectURL = vi.fn();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
});
