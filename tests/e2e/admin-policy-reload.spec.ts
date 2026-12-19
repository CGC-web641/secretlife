import { expect, test, type Page } from "@playwright/test";

// A document keeps its Content Security Policy across in-app navigation (ADR 0022), so the admin
// area loads the page again when staff cross between the sign-in pages and the rest. Neither page
// here needs a database or a session.

/** Waits until the page is interactive. Not "networkidle": the sign-in page never goes quiet. */
async function waitUntilReady(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as Window & { next?: { router?: unknown } }).next?.router !== undefined);
}

/** Moves with the app router, as a server action's redirect does, and marks the current document. */
async function navigateInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => {
    const w = window as Window & { sameDocument?: boolean; next?: { router?: { push(href: string): void } } };
    if (!w.next?.router) throw new Error("app router not ready");
    w.sameDocument = true;
    w.next.router.push(to);
  }, path);
  await expect(page).toHaveURL(new RegExp(`${path}$`, "u"));
}

const sameDocument = (page: Page) => page.evaluate(() => (window as Window & { sameDocument?: boolean }).sameDocument === true);

test("crossing between sign-in and the rest of the admin area loads a new document, once", async ({ page }) => {
  await page.goto("/admin/login");
  await waitUntilReady(page);
  await navigateInApp(page, "/admin/reset/not-a-token");
  await expect.poll(() => sameDocument(page).catch(() => true)).toBe(false);
  await expect(page.getByRole("heading", { level: 1, name: "Choose a new password" })).toBeVisible();

  // It settles: the new document isn't loaded again.
  await waitUntilReady(page);
  const loads: string[] = [];
  page.on("request", (request) => { if (request.isNavigationRequest()) loads.push(request.url()); });
  await navigateInApp(page, "/admin/reset/another-token");
  await expect(page.getByRole("heading", { level: 1, name: "Choose a new password" })).toBeVisible();
  expect(await sameDocument(page)).toBe(true);
  expect(loads).toEqual([]);
});

test("moving between two sign-in pages stays in the same document", async ({ page }) => {
  await page.goto("/admin/login");
  await waitUntilReady(page);
  await navigateInApp(page, "/admin/forgot-password");
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Staff sign in");
  expect(await sameDocument(page)).toBe(true);
});
