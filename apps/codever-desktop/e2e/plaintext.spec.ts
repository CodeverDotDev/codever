import { randomBytes } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { prepareEncryption } from '../src/core/encryption';
import { openWithPassphrase, parseVaultHeader } from '../src/core/keys';
import { findAppFiles, findInFiles } from './app-files';
import {
  confirmDialogs,
  expect,
  restarted,
  setUpPassphrase,
  test,
} from './vault-test';

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

/** A word that cannot be in any file by chance. Tags are saved in lowercase. */
const secret = (name: string) => `${name}${randomBytes(6).toString('hex')}`;

const secrets = {
  passphrase: secret('passphrase'),
  title: secret('title'),
  tag: secret('tag'),
  content: secret('content'),
  changedContent: secret('changed'),
  fieldLabel: secret('label'),
  fieldValue: secret('value'),
  reference: secret('reference'),
  searchTerm: secret('search'),
  importedName: secret('imported'),
  importedContent: secret('importedcontent'),
  deletedTitle: secret('deletedtitle'),
  deletedContent: secret('deletedcontent'),
  draftTitle: secret('drafttitle'),
  draftContent: secret('draftcontent'),
};

/**
 * Uses the app like a user, and then searches everything it wrote for what was
 * typed. The unit tests check that each file is encrypted. This test would also
 * notice files nobody thought of, such as a cache or log of Chromium.
 */
test('nothing readable is written to the disk', async ({
  app,
  page,
  folder,
}) => {
  // The folder was created before the app started. File systems may round times
  // down.
  const since = new Date((await stat(folder)).birthtimeMs - 2000);
  const vaultFile = path.join(folder, 'vault/vault.json');
  const drafts = () => readdir(path.join(folder, 'vault/drafts'));

  // The first backup asks for a passphrase and leaves the app lock off, so that
  // all kinds of keys are in use: passphrase, recovery key and the copy of the
  // vault key for this computer. The backup is searched as well.
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, path.join(folder, 'my.codever-backup'));
  const createBackup = async () => {
    await button(page, 'Backup').click();
    await button(page, 'Create a backup').click();
  };
  await createBackup();
  const recoveryKey = await setUpPassphrase(page, secrets.passphrase);
  await expect(page.getByText('The backup was saved.')).toBeVisible();
  await button(page, 'Notes').click();
  await prepareEncryption();
  const header = parseVaultHeader(await readFile(vaultFile, 'utf8'));
  // The page never gets the vault key, so the test opens the vault itself.
  const vaultKey = openWithPassphrase(header, secrets.passphrase);
  const forbidden = {
    ...secrets,
    recoveryKey,
    recoveryKeyWithoutDashes: recoveryKey.replaceAll('-', ''),
    vaultKey,
  };
  const findSecrets = async () =>
    findInFiles(await findAppFiles(folder, since), forbidden);

  // A note with all fields. Checked before saving, while there is a draft.
  await button(page, 'New note').click();
  await page.getByLabel('Title', { exact: true }).fill(secrets.title);
  await page.getByLabel('Tags', { exact: true }).fill(secrets.tag);
  await page.getByLabel('Content (Markdown)').fill(secrets.content);
  await button(page, 'Add a field').click();
  await page.getByLabel('Label of field 1').fill(secrets.fieldLabel);
  await page.getByLabel('Value of field 1').fill(secrets.fieldValue);
  await page.getByLabel('Reference (optional)').fill(secrets.reference);
  await expect.poll(drafts).toHaveLength(1);
  expect(await findSecrets()).toEqual([]);
  await button(page, 'Save').click();
  await button(page, 'Edit').click();
  await page.getByLabel('Content (Markdown)').fill(secrets.changedContent);
  await button(page, 'Save').click();
  await button(page, '← All notes').click();

  // An imported file, whose name is saved as well.
  const choosing = page.waitForEvent('filechooser');
  await button(page, 'Import a file').click();
  await (
    await choosing
  ).setFiles({
    name: `${secrets.importedName}.md`,
    mimeType: 'text/markdown',
    buffer: Buffer.from(secrets.importedContent),
  });
  await button(page, 'Save').click();
  await expect(page.getByText(secrets.importedContent)).toBeVisible();
  await button(page, '← All notes').click();

  // A deleted note.
  await button(page, 'New note').click();
  await page.getByLabel('Title', { exact: true }).fill(secrets.deletedTitle);
  await page.getByLabel('Content (Markdown)').fill(secrets.deletedContent);
  await button(page, 'Save').click();
  await button(page, 'Delete…').click();
  await button(page, 'Delete note').click();

  // Searches, one with a result and one without.
  const list = page.locator('[data-notes] button');
  const search = page.getByLabel('Search all notes');
  await expect(list).toHaveCount(2);
  await search.fill(secrets.importedContent);
  await expect(list).toHaveCount(1);
  await search.fill(secrets.searchTerm);
  await expect(page.getByText('No note matches.')).toBeVisible();
  await search.fill('');
  await page.getByLabel('Tag', { exact: true }).selectOption(secrets.tag);
  await expect(list).toHaveCount(1);

  // Now with all the notes.
  await createBackup();
  await expect(page.getByText('The backup was saved.')).toBeVisible();
  await button(page, 'Notes').click();

  // Quitting while a new note is open keeps it as a draft.
  await button(page, 'New note').click();
  await page.getByLabel('Title', { exact: true }).fill(secrets.draftTitle);
  await page.getByLabel('Content (Markdown)').fill(secrets.draftContent);
  expect(await findSecrets()).toEqual([]);
  await app.close();
  expect(await drafts()).toHaveLength(1);
  expect(await findSecrets()).toEqual([]);

  // Opening decrypts everything again.
  await restarted(folder, async (again, newApp) => {
    await confirmDialogs(newApp);
    await expect(again.locator('[data-draft]')).toContainText(
      secrets.draftTitle
    );
    await expect(again.locator('[data-notes] button')).toHaveCount(2);

    // Entering the passphrase, to turn on the app lock and to unlock.
    const enterPassphrase = async (submit: string) => {
      await again
        .getByLabel('Passphrase', { exact: true })
        .fill(secrets.passphrase);
      await button(again, submit).click();
    };
    await button(again, 'Security').click();
    await button(again, 'Turn on the app lock').click();
    await enterPassphrase('Turn on');
    await button(again, 'Lock now').click();
    await expect(again.getByText('The vault is locked.')).toBeVisible();
    await enterPassphrase('Unlock');
    await expect(again.locator('[data-notes] button')).toHaveCount(2);
  });
  expect(await findSecrets()).toEqual([]);

  // Without this, a search in the wrong place would find nothing either.
  const files = await findAppFiles(folder, since);
  expect(await findInFiles(files, { vaultId: header.vaultId })).toEqual(
    expect.arrayContaining([
      `vaultId in ${vaultFile}`,
      `vaultId in ${path.join(folder, 'my.codever-backup')}`,
    ])
  );
});
