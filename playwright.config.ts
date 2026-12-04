import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "npm run start",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 120_000,
        // Test-only guest-limit headroom (see lib/rate-limit.ts): the full
        // suite makes ~22 counted conversions, over the real 20/day guest
        // budget shared by one test server. Production never sets this.
        env: { PTH_E2E_GUEST_LIMIT: "200" },
      },
});
