import { expect, test as setup } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { AUTH_FILE } from './auth-file';

/** Logs in as the local mock user once; the personal tests reuse the session. */
setup('log in as mock', async ({ page, context }) => {
  await page.goto('/');
  await page.getByText('Login/Register', { exact: true }).click();
  await page.locator('#username').fill('mock');
  await page.locator('#password').fill('mock');
  await page.locator('#kc-login').click();

  await expect(page).toHaveURL(/^http:\/\/localhost:4200\//);
  await expect(page.getByText('Login/Register', { exact: true })).toBeHidden();

  // Keep only the cookies: localStorage holds cached API responses, which
  // would leak from this session into every test.
  const { cookies } = await context.storageState();
  mkdirSync(dirname(AUTH_FILE), { recursive: true });
  writeFileSync(AUTH_FILE, JSON.stringify({ cookies, origins: [] }));
});
