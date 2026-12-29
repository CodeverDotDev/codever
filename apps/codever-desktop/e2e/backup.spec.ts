import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';
import type { VaultWindow } from './vault-test';
import { expect, restarted, test } from './vault-test';

const PASSPHRASE = 'a long passphrase';

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

/** The dialogs belong to the system, so the test answers for the user. */
const answerDialogs = (app: ElectronApplication, target: string) =>
  app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [filePath],
    });
  }, target);

test('a backup is made, and restored on another computer', async ({
  app,
  page,
  folder,
}) => {
  const backup = path.join(folder, 'my.codever-backup');
  await answerDialogs(app, backup);
  await page.evaluate(() =>
    (window as unknown as VaultWindow).vault.saveNote({
      title: 'Bank',
      tags: ['money'],
      content: 'Secret content',
      contentType: 'markdown',
    })
  );
  await page.reload();
  await expect(page.getByText('If it is lost or breaks')).toBeVisible();
  await button(page, 'Go to backup').click();
  await button(page, 'Create a backup').click();

  // The first backup needs a passphrase, and then goes on by itself.
  await page.getByLabel('New passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByLabel('Repeat new passphrase').fill(PASSPHRASE);
  await button(page, 'Continue').click();
  const recoveryKey = (await page
    .locator('[data-recovery-key]')
    .textContent())!.trim();
  await button(page, 'I have saved it').click();
  const label = await page.locator('label').textContent();
  const group = Number(label!.match(/group (\d+)/)![1]);
  await page.locator('#group').fill(recoveryKey.split('-')[group - 1]);
  await button(page, 'Finish').click();
  await expect(page.getByText('The backup was saved.')).toBeVisible();
  await expect(page.getByText('Last backup:')).toBeVisible();
  await button(page, 'Notes').click();
  await expect(page.getByText('Bank')).toBeVisible();
  await expect(page.getByText('Go to backup')).toHaveCount(0);

  const other = await mkdtemp(path.join(tmpdir(), 'codever-vault-'));
  try {
    await restarted(other, async (newPage, newApp) => {
      await answerDialogs(newApp, backup);
      await button(newPage, 'Backup').click();
      await button(newPage, 'Restore a backup').click();
      await button(newPage, 'Choose a file').click();
      await newPage
        .getByLabel('Passphrase', { exact: true })
        .fill('a wrong passphrase');
      await button(newPage, 'Check the backup').click();
      await expect(
        newPage.getByText('This passphrase is wrong.')
      ).toBeVisible();
      await newPage.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
      await button(newPage, 'Check the backup').click();
      await expect(newPage.getByText('1 note', { exact: true })).toBeVisible();
      await button(newPage, 'Replace the vault').click();
      await expect(newPage.getByText('The backup was restored.')).toBeVisible();
      await expect(button(newPage, 'Show in Finder')).toBeVisible();
      await button(newPage, 'Notes').click();
      await expect(newPage.getByText('Bank')).toBeVisible();
    });
    // The Keychain opens the restored vault from now on.
    await restarted(other, async (newPage) => {
      await newPage.getByText('Bank').click();
      await expect(newPage.getByText('Secret content')).toBeVisible();
    });
  } finally {
    await rm(other, { recursive: true, force: true });
  }
});

test('notes are exported after a warning', async ({ app, page, folder }) => {
  const target = path.join(folder, 'target');
  await mkdir(target);
  await answerDialogs(app, target);
  await page.evaluate(() =>
    (window as unknown as VaultWindow).vault.saveNote({
      title: 'Bank/Card',
      tags: ['money'],
      content: 'Secret content',
      contentType: 'markdown',
    })
  );
  await button(page, 'Backup').click();
  await button(page, 'Export notes').click();
  await expect(page.getByText('are not encrypted')).toBeVisible();
  expect(await readdir(target)).toEqual([]);
  await button(page, 'Export without encryption').click();
  await expect(page.getByText('1 note exported.')).toBeVisible();
  const [name] = await readdir(target);
  expect((await readdir(path.join(target, name))).sort()).toEqual([
    'Bank-Card.md',
    'notes.json',
  ]);
  expect(await readFile(path.join(target, name, 'Bank-Card.md'), 'utf8')).toBe(
    'Secret content'
  );
});

test('quitting waits until a stopped export has deleted its files', async ({
  app,
  page,
  folder,
}) => {
  const target = path.join(folder, 'export');
  await mkdir(target);
  await answerDialogs(app, target);
  await page.evaluate(async () => {
    const { vault } = window as unknown as VaultWindow;
    for (const title of ['First', 'Second']) {
      await vault.saveNote({
        title,
        tags: [],
        content: 'Secret content',
        contentType: 'markdown',
      });
    }
  });
  // A disk that does not answer when the second note is written.
  await app.evaluate(({ dialog }) => {
    const fs = process.getBuiltinModule('node:fs/promises');
    const { open } = fs;
    const test = { questions: [] as string[], answer: () => {}, files: 0 };
    Object.assign(globalThis, { test });
    const answered = new Promise<void>((done) => (test.answer = done));
    fs.open = (async (...args: Parameters<typeof open>) => {
      if (String(args[0]).endsWith('.md') && ++test.files === 2) {
        await answered;
      }
      return open(...args);
    }) as typeof open;
    // Stays open until the app closes it, like the real one without a click.
    dialog.showMessageBox = ((...args: unknown[]) => {
      const options = args.at(-1) as { message: string; signal?: AbortSignal };
      test.questions.push(options.message);
      return new Promise((done) =>
        options.signal?.addEventListener('abort', () =>
          done({ response: 0, checkboxChecked: false })
        )
      );
    }) as typeof dialog.showMessageBox;
  });
  type Test = { questions: string[]; answer: () => void; files: number };
  const read = () =>
    app.evaluate(() => {
      const { questions, files } = (globalThis as unknown as { test: Test })
        .test;
      return { questions, files };
    });
  // Not awaited: the page is gone before there is an answer.
  await page.evaluate(
    () => void (window as unknown as VaultWindow).vault.exportNotes()
  );
  await expect.poll(async () => (await read()).files).toBe(2);
  expect(await readdir(target)).toHaveLength(1);

  await app.evaluate(({ app }) => app.quit());
  await expect
    .poll(async () => (await read()).questions)
    .toEqual(['The export is still being stopped.']);
  const closed = app.waitForEvent('close');
  await app.evaluate(() =>
    (globalThis as unknown as { test: Test }).test.answer()
  );
  await closed;
  expect(await readdir(target)).toEqual([]);
});
