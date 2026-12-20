import { defineConfig } from "@playwright/test";

const server = process.env.PROC_COMPOSE_URL_WEB_HTTP || "http://127.0.0.1:4173";
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [["list"]],
  webServer: !process.env.FOLIO_URL && !process.env.PROC_COMPOSE_URL_WEB_HTTP ? {
    command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173/folio/",
    reuseExistingServer: false,
    timeout: 30_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  } : undefined,
  use: {
    baseURL: process.env.FOLIO_URL || `${server}/folio/`,
    browserName: "chromium",
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {},
  },
});
