import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/builder-versions",
  workers: 1,
  timeout: 45_000,
  reporter: [["line"], ["json", { outputFile: ".artifacts/builder-versions/browser-results.json" }]],
  outputDir: "test-results/builders",
  use: {
    headless: true,
    baseURL: "http://127.0.0.1:6410",
    proxy: { server: "http://127.0.0.1:4399", bypass: "127.0.0.1,localhost,[::1]" },
    serviceWorkers: "block",
    trace: "retain-on-failure",
  },
  webServer: [
    { command: "bun tests/e2e/sentry-blocking-proxy.ts", url: "http://127.0.0.1:4399/__guard__/health", reuseExistingServer: false },
    { command: "node tests/builder-versions/server.mjs", url: "http://127.0.0.1:6410/__health", reuseExistingServer: false },
  ],
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
});
