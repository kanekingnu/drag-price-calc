import { defineConfig, devices } from "@playwright/test";

// 公開時と同じく、リポジトリ名の付いたパスで配信して確かめる。
const BASE_PATH = "/drug-price-calc";
const PORT = 4173;
const chromium = { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined };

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
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions: chromium } },
    { name: "mobile", use: { ...devices["Pixel 7"], launchOptions: chromium } },
    // iPhone のブラウザは、どれも Safari と同じ WebKit で動く
    { name: "iphone", use: devices["iPhone 15"] },
  ],
  webServer: {
    command: "npm run build && npm start",
    url: `http://localhost:${PORT}${BASE_PATH}/`,
    env: { BASE_PATH, PORT: String(PORT) },
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
