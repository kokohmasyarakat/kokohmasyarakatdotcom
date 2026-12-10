import { defineConfig, devices } from "@playwright/test";

// Runs against `next dev`, which uses the local D1/R2/KV bindings from wrangler.jsonc and
// EMAIL_PROVIDER=log, so verification emails can be read back from /api/dev/outbox.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
