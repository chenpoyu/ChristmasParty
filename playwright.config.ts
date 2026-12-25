import { defineConfig } from '@playwright/test'

/**
 * E2E：使用本機已安裝的 Google Chrome（channel: chrome），不下載 Playwright 瀏覽器。
 * 對 production build（vite preview, 127.0.0.1:5181）執行；請先 npm run build。
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  expect: { timeout: 10_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    channel: 'chrome',
    baseURL: 'http://127.0.0.1:5181/',
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js preview --port 5181 --strictPort',
    url: 'http://127.0.0.1:5181/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
