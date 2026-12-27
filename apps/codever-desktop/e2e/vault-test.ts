import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron, test as base } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

/** The compiled test build. */
export const TEST_BUILD = path.resolve(import.meta.dirname, '../build/test');

/**
 * Playwright can control Electron like a browser: `page` is the window's page,
 * and `app.evaluate` runs code in the main process.
 *
 * Starts the test build with an empty vault folder. Links the app would open
 * in the system are recorded in `openedLinks` instead.
 */
export const test = base.extend<{
  app: ElectronApplication;
  page: Page;
  openedLinks: () => Promise<string[]>;
}>({
  // eslint-disable-next-line no-empty-pattern
  app: async ({}, use) => {
    const folder = await mkdtemp(path.join(tmpdir(), 'codever-vault-'));
    const app = await _electron.launch({
      args: [TEST_BUILD],
      env: {
        ...(process.env as Record<string, string>),
        CODEVER_VAULT_TEST_DIR: folder,
      },
    });
    await app.evaluate(({ shell }) => {
      const opened: string[] = [];
      Object.assign(globalThis, { openedLinks: opened });
      shell.openExternal = async (url) => void opened.push(url);
    });
    await use(app);
    await app.close();
    await rm(folder, { recursive: true, force: true });
  },
  page: async ({ app }, use) => {
    const page = await app.firstWindow();
    await page.getByRole('heading', { name: 'Codever Vault' }).waitFor();
    await use(page);
  },
  openedLinks: async ({ app }, use) => {
    await use(() =>
      app.evaluate(
        () => (globalThis as unknown as { openedLinks: string[] }).openedLinks
      )
    );
  },
});

export { expect } from '@playwright/test';
