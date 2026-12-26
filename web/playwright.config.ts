import { defineConfig, devices } from '@playwright/test';

const previewCommand =
  process.platform === 'win32'
    ? 'npm.cmd run preview -- --host 127.0.0.1 --port 4173'
    : 'npm run preview -- --host 127.0.0.1 --port 4173';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1920, height: 1080 },
      },
    },
    {
      name: 'ipad-webkit',
      use: {
        ...devices['iPad Pro 11 landscape'],
      },
    },
    {
      name: 'iphone-webkit',
      use: {
        ...devices['iPhone 15'],
      },
    },
  ],
  webServer: {
    command: previewCommand,
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 20_000,
  },
});
