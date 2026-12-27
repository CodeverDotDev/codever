import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
});
