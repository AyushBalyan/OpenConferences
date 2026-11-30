import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests for apps/web-v2. Run them with `infra/redesign/e2e.sh`, which
 * starts the API, the worker and the app, seeds the invented conference and
 * hands this config the submit link.
 *
 * On a developer's machine the tests drive the installed Chrome, so nothing
 * has to be downloaded. CI installs Playwright's own Chromium.
 */
export default defineConfig({
  testDir: './e2e-redesign',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    // `localhost`, not 127.0.0.1: the sign-in cookie is tied to the name.
    baseURL: process.env.WEB_URL ?? 'http://localhost:3100',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.CI ? {} : { channel: 'chrome' }),
      },
    },
  ],
});
