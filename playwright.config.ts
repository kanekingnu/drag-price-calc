import { defineConfig, devices } from "@playwright/test";

// 公開時と同じく、リポジトリ名の付いたパスで配信して確かめる。
const BASE_PATH = "/drug-price-calc";
const PORT = 4173;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}${BASE_PATH}/`,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    trace: "on-first-retry",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined },
  },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "mobile", use: devices["Pixel 7"] },
  ],
  webServer: {
    command: "npm run build && npm start",
    url: `http://localhost:${PORT}${BASE_PATH}/`,
    env: { BASE_PATH, PORT: String(PORT) },
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
