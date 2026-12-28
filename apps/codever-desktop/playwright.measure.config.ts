import { defineConfig } from '@playwright/test';

/** For `npm run measure:notes`, which must run alone to get useful times. */
export default defineConfig({
  testDir: './e2e',
  testMatch: '*.measure.ts',
  workers: 1,
  reporter: 'list',
});
