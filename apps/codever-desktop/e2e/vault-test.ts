import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron, test as base } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import type { VaultApi } from '../src/preload/api';

/** The compiled test build. */
export const TEST_BUILD = path.resolve(import.meta.dirname, '../build/test');

/** For code inside `page.evaluate`, which runs in the page. */
export type VaultWindow = Window & { vault: VaultApi };

/** Starts the test build. The folder is where the app keeps its files. */
export const launch = (folder: string): Promise<ElectronApplication> =>
  _electron.launch({
    // A simulated camera, since not every computer has a real one. Without any,
    // asking for it fails before the app gets to refuse it.
    args: ['--use-fake-device-for-media-stream', TEST_BUILD],
    env: {
      ...(process.env as Record<string, string>),
      CODEVER_VAULT_TEST_DIR: folder,
    },
  });

/** The page of the window, once it shows the state of the vault. */
export async function openPage(app: ElectronApplication): Promise<Page> {
  const page = await app.firstWindow();
  await page.getByRole('heading', { name: 'Codever Vault' }).waitFor();
  await page.getByText('Opening your vault').waitFor({ state: 'detached' });
  return page;
}

/**
 * Chooses a passphrase and confirms the recovery key in the real screens, from
 * the moment they ask for a new passphrase. Returns the recovery key.
 */
export async function setUpPassphrase(
  page: Page,
  passphrase: string,
  whileShown?: (recoveryKey: string) => Promise<void>
): Promise<string> {
  const click = (name: string) => page.getByRole('button', { name }).click();
  await page.getByLabel('New passphrase', { exact: true }).fill(passphrase);
  await page.getByLabel('Repeat new passphrase').fill(passphrase);
  await click('Continue');
  const shown = await page.locator('[data-recovery-key]').textContent();
  const recoveryKey = shown!.trim();
  await whileShown?.(recoveryKey);
  await click('I have saved it');
  const label = await page.locator('label').textContent();
  const group = Number(label!.match(/group (\d+)/)![1]);
  await page.locator('#group').fill(recoveryKey.split('-')[group - 1]);
  await click('Finish');
  return recoveryKey;
}

/** Runs `use` with the app started again in the same folder. */
export async function restarted(
  folder: string,
  use: (page: Page, app: ElectronApplication) => Promise<void>
): Promise<void> {
  const app = await launch(folder);
  try {
    await use(await openPage(app), app);
  } finally {
    await app.close();
  }
}

/**
 * Clicks the second button of every question from the main process, such as
 * "Turn on" for the app lock. The first one never changes anything.
 */
export const confirmDialogs = (app: ElectronApplication): Promise<void> =>
  app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (async () => ({
      response: 1,
      checkboxChecked: false,
    })) as typeof dialog.showMessageBox;
  });

/**
 * Playwright can control Electron like a browser: `page` is the window's page,
 * and `app.evaluate` runs code in the main process.
 *
 * Starts the test build with an empty folder. Links the app would open in the
 * system are recorded in `openedLinks` instead.
 */
export const test = base.extend<{
  folder: string;
  app: ElectronApplication;
  page: Page;
  openedLinks: () => Promise<string[]>;
}>({
  // eslint-disable-next-line no-empty-pattern
  folder: async ({}, use) => {
    const folder = await mkdtemp(path.join(tmpdir(), 'codever-vault-'));
    await use(folder);
    await rm(folder, { recursive: true, force: true });
  },
  app: async ({ folder }, use) => {
    const app = await launch(folder);
    await app.evaluate(({ shell }) => {
      const opened: string[] = [];
      Object.assign(globalThis, { openedLinks: opened });
      shell.openExternal = async (url) => void opened.push(url);
    });
    await use(app);
    await app.close();
  },
  page: async ({ app }, use) => {
    await use(await openPage(app));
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
