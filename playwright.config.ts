import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end suite. It starts its own API (port 3100) and web server (port 5174) against the disposable test
 * database, so it never touches a developer's running servers or data. Build first: `yarn build`.
 * Uses the system Microsoft Edge so no browser download is needed; set E2E_BROWSER=chromium to use Playwright's.
 */
const TEST_DB =
  process.env.TEST_DATABASE_URL ??
  'postgresql://whatif:whatif_local_dev@localhost:5433/whatif_test?schema=public';

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    channel: process.env.E2E_BROWSER === 'chromium' ? undefined : 'msedge',
  },
  webServer: [
    {
      command: 'node apps/api/dist/main.js',
      url: 'http://localhost:3100/api/v1/health/live',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'development',
        API_PORT: '3100',
        WEB_ORIGIN: 'http://localhost:5174',
        DATABASE_URL: TEST_DB,
        AUTH_RATE_LIMIT_MAX: '1000',
        EMAIL_TRANSPORT: 'memory',
        LOG_LEVEL: 'warn',
      },
    },
    {
      command: 'yarn workspace @whatif/web exec vite --port 5174 --strictPort',
      url: 'http://localhost:5174',
      reuseExistingServer: false,
      timeout: 60_000,
      env: { API_PROXY_TARGET: 'http://localhost:3100' },
    },
  ],
});
