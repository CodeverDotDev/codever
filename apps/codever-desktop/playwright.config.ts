import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  // GitHub's Macs are several times slower than a current one, and have fewer
  // processor cores.
  timeout: process.env.CI ? 120_000 : 30_000,
  expect: { timeout: process.env.CI ? 20_000 : 5_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  reporter: 'list',
});
