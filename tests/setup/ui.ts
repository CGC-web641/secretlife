import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { navigation } from "./navigation-mock";

// Outside Next there is no app router: tests drive the pathname and spy on navigation.
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => navigation.router,
  useSearchParams: () => new URLSearchParams(),
}));

let blobId = 0;

beforeEach(() => {
  navigation.pathname = "/";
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
