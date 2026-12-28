import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';
import type { VaultWindow } from './vault-test';
import { expect, launch, openPage, test } from './vault-test';

const PASSPHRASE = 'a long passphrase';

const getState = (page: Page) =>
  page.evaluate(() => (window as unknown as VaultWindow).vault.getState());

const readDevice = async (folder: string) =>
  JSON.parse(await readFile(path.join(folder, 'vault/device.json'), 'utf8'));

/** Runs `use` with the app started again in the same folder. */
async function restarted(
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

test('the vault opens again without a passphrase', async ({
  app,
  page,
  folder,
}) => {
  await expect(page.getByText('The app lock is off.')).toBeVisible();
  const saved = await page.evaluate(() =>
    (window as unknown as VaultWindow).vault.saveNote({
      title: 'Kept title',
      tags: ['kept'],
      content: 'Kept content',
      contentType: 'markdown',
    })
  );
  expect(saved.ok).toBe(true);
  const id = saved.ok ? saved.value : '';
  await app.close();

  await restarted(folder, async (again) => {
    await expect(again.getByText('The app lock is off.')).toBeVisible();
    await expect(again.getByLabel('Passphrase')).toHaveCount(0);
    const note = await again.evaluate(
      (noteId) => (window as unknown as VaultWindow).vault.getNote(noteId),
      id
    );
    expect(note).toMatchObject({
      ok: true,
      value: { title: 'Kept title', content: 'Kept content' },
    });
  });
});

test('the app lock needs the passphrase after sleep and a restart', async ({
  app,
  page,
  folder,
}) => {
  // Setup in the real screens, with the real key derivation.
  await page.getByRole('button', { name: 'Turn on the app lock' }).click();
  await page.getByLabel('New passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByLabel('Repeat new passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Continue' }).click();
  const recoveryKey = (await page
    .locator('[data-recovery-key]')
    .textContent())!.trim();
  expect(recoveryKey).toMatch(/^([0-9A-Z]{4}-){13}[0-9A-Z]{4}$/);

  // The save dialog belongs to the system, so the test answers for the user.
  const target = path.join(folder, 'recovery key.txt');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, target);
  await page.getByRole('button', { name: 'Save as a text file' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  expect(await readFile(target, 'utf8')).toContain(recoveryKey);
  expect((await stat(target)).mode & 0o777).toBe(0o600);

  await page.getByRole('button', { name: 'I have saved it' }).click();
  const label = await page.locator('label').textContent();
  const group = Number(label!.match(/group (\d+)/)![1]);
  await page.locator('#group').fill(recoveryKey.split('-')[group - 1]);
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByText('The app lock is on.')).toBeVisible();
  expect(await readDevice(folder)).toEqual({ formatVersion: 1, appLock: true });

  // Marks this page, to see that locking replaces it with a new one.
  await page.evaluate(() => Object.assign(window, { oldPage: true }));
  await app.evaluate(({ powerMonitor }) => void powerMonitor.emit('suspend'));
  await expect(page.getByText('The vault is locked.')).toBeVisible();
  expect(await page.evaluate(() => 'oldPage' in window)).toBe(false);
  expect(
    await page.evaluate(() =>
      (window as unknown as VaultWindow).vault.listNotes()
    )
  ).toEqual({ ok: false, code: 'vault-closed' });

  await page.getByLabel('Passphrase').fill('a wrong passphrase');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText('This passphrase is wrong.')).toBeVisible();
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText('The app lock is on.')).toBeVisible();
  await page.getByRole('button', { name: 'Lock now' }).click();
  await expect(page.getByText('The vault is locked.')).toBeVisible();
  await app.close();

  await restarted(folder, async (again) => {
    expect(await getState(again)).toEqual({
      ok: true,
      value: { kind: 'locked' },
    });
    await again
      .getByRole('button', { name: 'Forgot your passphrase?' })
      .click();
    await again.getByLabel('Recovery key').fill(recoveryKey);
    await again.getByRole('button', { name: 'Unlock' }).click();
    await expect(again.getByText('Choose a new passphrase')).toBeVisible();
  });
});

test('sleep does not lock the vault while the app lock is off', async ({
  app,
  page,
}) => {
  await app.evaluate(({ powerMonitor }) => {
    powerMonitor.emit('suspend');
    powerMonitor.emit('lock-screen');
  });
  expect(await getState(page)).toMatchObject({
    ok: true,
    value: { kind: 'open' },
  });
});
