import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4178/chat-calender/';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    timezoneId: 'Europe/London',
    locale: 'en-GB',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node --import tsx scripts/serve-pages.ts',
    url: baseURL,
    reuseExistingServer: false,
  },
});
