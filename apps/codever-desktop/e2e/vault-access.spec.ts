import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from '@playwright/test';
import type { VaultWindow } from './vault-test';
import {
  confirmDialogs,
  expect,
  restarted,
  setUpPassphrase,
  test,
} from './vault-test';

const PASSPHRASE = 'a long passphrase';

const getState = (page: Page) =>
  page.evaluate(() => (window as unknown as VaultWindow).vault.getState());

const readDevice = async (folder: string) =>
  JSON.parse(await readFile(path.join(folder, 'vault/device.json'), 'utf8'));

const openSecurity = (page: Page) =>
  page.getByRole('button', { name: 'Security' }).click();

test('the vault opens again without a passphrase', async ({
  app,
  page,
  folder,
}) => {
  await expect(page.getByText('There are no notes yet.')).toBeVisible();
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
    await expect(again.getByText('Kept title')).toBeVisible();
    await expect(again.getByLabel('Passphrase', { exact: true })).toHaveCount(
      0
    );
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
  await openSecurity(page);
  await confirmDialogs(app);
  // Setup in the real screens, with the real key derivation.
  await page.getByRole('button', { name: 'Turn on the app lock' }).click();
  const recoveryKey = await setUpPassphrase(page, PASSPHRASE, async (shown) => {
    expect(shown).toMatch(/^([0-9A-Z]{4}-){13}[0-9A-Z]{4}$/);
    // The save dialog belongs to the system, so the test answers for the user.
    const target = path.join(folder, 'recovery key.txt');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, target);
    await page.getByRole('button', { name: 'Save as a text file' }).click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    expect(await readFile(target, 'utf8')).toContain(shown);
    expect((await stat(target)).mode & 0o777).toBe(0o600);
  });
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

  await page
    .getByLabel('Passphrase', { exact: true })
    .fill('a wrong passphrase');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText('This passphrase is wrong.')).toBeVisible();
  const passphrase = page.getByLabel('Passphrase', { exact: true });
  await passphrase.fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Show passphrase' }).click();
  await expect(passphrase).toHaveAttribute('type', 'text');
  await expect(passphrase).toBeFocused();
  await page.getByRole('button', { name: 'Unlock' }).click();
  await openSecurity(page);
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

test('code in the page cannot turn on the app lock by itself', async ({
  app,
  page,
  folder,
}) => {
  await app.evaluate(({ dialog }) => {
    const questions: string[] = [];
    Object.assign(globalThis, { questions });
    dialog.showMessageBox = (async (...args: unknown[]) => {
      questions.push((args.at(-1) as { message: string }).message);
      return { response: 0, checkboxChecked: false };
    }) as typeof dialog.showMessageBox;
  });
  const result = await page.evaluate(async (passphrase) => {
    const { vault } = window as unknown as VaultWindow;
    const setup = await vault.beginSetup(passphrase);
    if (setup.ok) {
      const { recoveryKey, requestedGroup } = setup.value;
      await vault.confirmRecoveryKey(
        recoveryKey.split('-')[requestedGroup - 1]
      );
    }
    return vault.turnOnAppLock(passphrase);
  }, PASSPHRASE);
  expect(result).toMatchObject({ ok: true, value: { appLock: false } });
  expect(
    await app.evaluate(
      () => (globalThis as unknown as { questions: string[] }).questions
    )
  ).toEqual(['Turn on the app lock?']);
  // The Keychain still opens the vault.
  expect((await readDevice(folder)).vaultKey).toBeTruthy();
});
