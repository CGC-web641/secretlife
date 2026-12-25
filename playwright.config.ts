import { defineConfig, devices } from "@playwright/test";
import { GREETING_SEEN_FLAG } from "./features/seasonal/christmas";

const PORT = 3100;

/**
 * The served build must not reach the remote dev database: storefront pages were prerendered from it
 * at build time and need no database to serve. Only the opt-in admin journey (E2E_ADMIN_INVITE_URL,
 * run by hand) keeps the configured DATABASE_URL. Prompt 16 points e2e at a disposable test database.
 */
const serverEnv: Record<string, string> = process.env.E2E_ADMIN_INVITE_URL ? {} : { DATABASE_URL: "" };

/**
 * Every test browser has already seen the Christmas greeting (ADR 0035), so it never opens over a
 * page under test. Reduced motion (below) already keeps the snow off.
 */
const seenSeasonal = { cookies: [], origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: GREETING_SEEN_FLAG, value: "1" }] }] };

/**
 * End-to-end and visual smoke tests. They run against a production build (`npm run build` first),
 * served by `next start`, so dev-only overlays never appear in screenshots.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"]],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled", caret: "hide" } },
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", reducedMotion: "reduce", storageState: seenSeasonal },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: serverEnv,
    timeout: 120_000,
  },
});
