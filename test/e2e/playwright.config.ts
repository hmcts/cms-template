import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.TEST_URL ?? "http://localhost:3209";

export default defineConfig({
  testDir: "./tests",
  // Imports the CCD definition (jurisdiction + case type + ext:createCase event)
  // before the suite so the full-stack run — incl. XUI Create Case — has a case
  // type to work with. See test/e2e/global-setup.ts.
  globalSetup: "./global-setup.ts",
  timeout: 30_000,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["html"], ["list"]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ignoreHTTPSErrors: true,
    // Chromium needs --no-sandbox in containers, and --disable-software-rasterizer
    // (alongside --disable-gpu) to stop the renderer hanging where no GPU/GL is
    // available (e.g. this devcontainer) — without it, page loads and DOM reads
    // time out. All four flags are no-ops on a normal desktop.
    launchOptions: {
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--disable-software-rasterizer"]
    }
  },
  projects: [{ name: "chrome", use: { ...devices["Desktop Chrome"] } }]
});
