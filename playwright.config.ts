import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";

// Kept free of imports from tests/ and src/: Playwright loads this file as CommonJS, and a module
// loaded here first cannot then be imported by the (ESM) specs. tests/e2e/env.ts has the same values.
const BASE_URL = `http://localhost:${process.env.E2E_PORT ?? 3000}`;
const CONSENT_VERSION = /CONSENT_VERSION = "([^"]+)"/.exec(readFileSync("src/lib/analytics/consent.ts", "utf8"))![1];
const CONSENT_DECIDED = { name: "km_consent", value: `00000000-0000-4000-8000-000000000000.${CONSENT_VERSION}.00.1765950000000` };

// Runs against `next dev`, which uses the local D1/R2/KV bindings from wrangler.jsonc and
// EMAIL_PROVIDER=log, so verification emails can be read back from /api/dev/outbox.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  // Long multi-page flows against `next dev`, which compiles each page on its first visit.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    storageState: { cookies: [{ name: CONSENT_DECIDED.name, value: CONSENT_DECIDED.value, domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] },
  },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
  webServer: {
    command: `pnpm dev --port ${process.env.E2E_PORT ?? 3000}`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
