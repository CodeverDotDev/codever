import { defineConfig } from '@playwright/test';
import { AUTH_FILE } from './e2e/support/auth-file';

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ...(isCI ? [['github'] as ['github']] : []),
  ],
  use: {
    baseURL: 'http://localhost:4200',
    browserName: 'chromium',
    viewport: { width: 1920, height: 1080 },
    // Requests made by a service worker would bypass the mocks.
    serviceWorkers: 'block',
    testIdAttribute: 'data-test',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'public', testDir: './e2e/public' },
    {
      name: 'setup',
      testDir: './e2e/support',
      testMatch: 'login.setup.ts',
    },
    {
      name: 'personal',
      testDir: './e2e/personal',
      dependencies: ['setup'],
      use: { storageState: AUTH_FILE },
    },
  ],
  webServer: {
    command: 'npm start',
    url: 'http://localhost:4200',
    reuseExistingServer: !isCI,
    timeout: 180_000,
  },
});
